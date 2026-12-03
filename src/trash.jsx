import React,{useEffect,useRef,useState} from 'react';

export function TrashDialog({form,onConfirm,onClose}){
  const dialog=useRef(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{dialog.current.showModal();},[]);
  const move=async()=>{if(busy)return;setBusy(true);setError('');try{await onConfirm();onClose();}catch(e){setError(e.message);}finally{setBusy(false);}};
  return <dialog ref={dialog} className="trash-dialog" aria-labelledby="trash-title" aria-describedby="trash-explanation" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}><h2 id="trash-title">Move this form to Trash?</h2><p className="trash-form-name">{form.definition.title}</p><p id="trash-explanation">Its public link will stop accepting responses. Your saved questions and answers stay in Trash, and you can restore the form later.</p><p className="muted">Restored forms stay closed until you publish them again. This does not permanently erase response data.</p>{error&&<div className="notice error" role="alert">{error}</div>}<div className="row-actions"><button autoFocus disabled={busy} className="key-button" onClick={onClose}>Keep form</button><button disabled={busy} className="key-button danger" onClick={move}>{busy?'Moving…':'Move to trash'}</button></div></dialog>;
}
