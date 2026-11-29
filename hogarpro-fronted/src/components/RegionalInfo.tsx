import { useEffect, useState } from 'react';
import { useI18n } from '../i18n/I18n';
import { formatDate, formatMoney, formatTime } from '../i18n/format';
export default function RegionalInfo() {
  const {language,t,stress}=useI18n();
  const [now,setNow]=useState<Date|null>(null);
  useEffect(()=>{setNow(new Date());const timer=setInterval(()=>setNow(new Date()),60000);return()=>clearInterval(timer);},[]);
  return <section className="regional-info card" aria-labelledby="regional-title"><div><h2 id="regional-title">{t('regional.title')}</h2><p>{t('regional.currencyValue')}</p></div><dl><div><dt>{t('regional.date')}</dt><dd>{now?formatDate(now):'—'}</dd></div><div><dt>{t('regional.time')}</dt><dd>{now?formatTime(now,language):'—'}</dd></div><div><dt>{t('regional.amount')}</dt><dd>{formatMoney(1250.5,language)}</dd></div></dl><small>{t('regional.disclaimer')}</small>{stress&&<small role="status">{t('regional.stress')}</small>}</section>;
}
