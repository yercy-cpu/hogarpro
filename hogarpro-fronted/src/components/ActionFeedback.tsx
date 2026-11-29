import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { statuses, type RequestStatus } from '../lib/api';
import StatusIcon from './StatusIcon';

interface Feedback { state:'progress'|'success'|'cancelled'; status?:RequestStatus }
export default function ActionFeedback() {
  const {t,tx}=useI18n();
  const [feedback,setFeedback]=useState<Feedback|null>(null);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>|undefined;
    const receive=(event:Event)=>{
      const detail=(event as CustomEvent).detail;
      if(!detail || !['progress','success','cancelled','error'].includes(detail.state))return;
      clearTimeout(timer);
      // API errors already have a specific inline alert in the invoking form.
      if(detail.state==='error'){setFeedback(null);return;}
      setFeedback({state:detail.state,status:typeof detail.status==='string'&&Object.prototype.hasOwnProperty.call(statuses,detail.status)?detail.status:undefined});
      if(detail.state!=='progress')timer=setTimeout(()=>setFeedback(null),7000);
    };
    window.addEventListener('hogarpro:action-feedback',receive);
    return()=>{clearTimeout(timer);window.removeEventListener('hogarpro:action-feedback',receive);};
  },[]);
  const message=!feedback?'':feedback.state==='progress'?t('accessibility.processing')
    :feedback.status?t('accessibility.statusUpdated',{status:tx(statuses[feedback.status])})
    :t(feedback.state==='cancelled'?'accessibility.cancelled':'accessibility.saved');
  return <aside className={feedback?'action-feedback':'feedback-announcer'}>
    <div role="status" aria-live="polite" aria-atomic="true">{feedback&&<><StatusIcon status={feedback.state==='progress'?'progress':feedback.status||feedback.state}/><span>{message}</span></>}</div>
    {feedback&&<button type="button" className="feedback-dismiss" onClick={()=>setFeedback(null)} aria-label={t('accessibility.dismiss')}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg></button>}
  </aside>;
}
