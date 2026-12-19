// Intentionally has no access to WebSocket, fetch or browser storage.
// The offline review can show the room panel but cannot create a session.
export function mountOfflineCrewPreview({doc, requested}) {
  const no = () => false;
  const status = {active:false,open:false,update(){},requestCampaign:no,requestWorld:no};
  if (!requested) return Object.freeze(status);
  const find = id => doc.getElementById(`rd-coop-${id}`);
  const button=find('entry'), panel=find('panel'), close=find('close');
  if (!button || !panel || !close) return Object.freeze(status);
  const dismiss=()=>{panel.hidden=true;button.focus();};
  const open=()=>{
    panel.hidden=false;
    find('status').textContent='Relay off. No room was created or joined.';
    close.focus();
  };
  button.hidden=false;
  doc.documentElement.classList.add('rd-coop-preview');
  button.addEventListener('click',open);
  close.addEventListener('click',dismiss);
  doc.addEventListener('keydown',event=>{if(!panel.hidden&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();dismiss();}},true);
  return Object.freeze({...status,get open(){return !panel.hidden;}});
}
