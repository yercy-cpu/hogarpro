import type { FeedbackState } from '../lib/multimodal';
import type { RequestStatus } from '../lib/api';

export default function StatusIcon({status}:{status:RequestStatus|FeedbackState|'info'}) {
  const paths: Record<string,string> = {
    quoted:'M8 8h8M8 12h8M8 16h4',contracted:'m7 12 3 3 7-7',en_route:'M6 13h12m-8-4 4 4-4 4',arrived:'M8 16V9l4-3 4 3v7Z',in_progress:'m8 16 8-8m-9 1 3 3m4 2 3 3',awaiting_confirmation:'M12 7v5l3 2',
    pending:'M12 7v5l3 2', progress:'M12 7v5l3 2',
    accepted:'m7 12 3 3 7-7', success:'m7 12 3 3 7-7',
    completed:'m5 12 3 3 5-5m0 5 6-6',
    rejected:'m8 8 8 8m0-8-8 8', error:'M12 7v6m0 3v1',
    cancelled:'M7 12h10', info:'M12 10v7m0-11v1'
  };
  return <svg className="status-icon" data-status-icon={status} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d={paths[status]}/></svg>;
}
