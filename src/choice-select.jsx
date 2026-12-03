import React,{useEffect,useId,useRef,useState} from 'react';

// Select-only combobox: mouse/touch options and keyboard navigation use the same choices.
export function ChoiceSelect({id,label,value,options,onChange,placeholder='Choose…',disabled=false}){
  const generated=useId(),listId=`choices-${generated.replaceAll(':','')}`,root=useRef(null),trigger=useRef(null),search=useRef({text:'',at:0});
  const [open,setOpen]=useState(false),[active,setActive]=useState(0),[up,setUp]=useState(false),[height,setHeight]=useState(260);
  const current=options.findIndex(o=>o.value===value),choice=options[current];
  useEffect(()=>{const outside=e=>{if(!root.current?.contains(e.target))setOpen(false);};document.addEventListener('pointerdown',outside,true);return()=>document.removeEventListener('pointerdown',outside,true);},[]);
  useEffect(()=>{if(open)root.current?.querySelector('[data-active="true"]')?.scrollIntoView({block:'nearest'});},[open,active]);
  const show=index=>{if(disabled||!options.length)return;const r=trigger.current.getBoundingClientRect(),below=innerHeight-r.bottom-18,above=r.top-18;setUp(below<210&&above>below);setHeight(Math.max(90,Math.min(280,Math.max(above,below))));setActive(index??Math.max(0,current));setOpen(true);};
  const choose=index=>{if(!options[index])return;onChange(options[index].value);setOpen(false);trigger.current?.focus();};
  function keys(e){
    if(disabled||!options.length)return;
    if(e.key==='Escape'&&open){e.preventDefault();e.stopPropagation();setOpen(false);return;}
    if(e.key==='Tab'){setOpen(false);return;}
    if(['ArrowDown','ArrowUp','Home','End','Enter',' '].includes(e.key)){
      e.preventDefault();
      if(e.key==='Enter'||e.key===' '){if(open)choose(active);else show();return;}
      const next=e.key==='Home'?0:e.key==='End'?options.length-1:e.key==='ArrowDown'?(active+1)%options.length:(active-1+options.length)%options.length;
      if(!open)show(e.key==='Home'?0:e.key==='End'?options.length-1:Math.max(0,current));else setActive(next);return;
    }
    if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
      const now=Date.now(),typed=(now-search.current.at>700?'':search.current.text)+e.key.toLowerCase();search.current={text:typed,at:now};const next=options.findIndex(o=>o.label.toLowerCase().startsWith(typed));if(next>=0){e.preventDefault();if(!open)show(next);else setActive(next);}
    }
  }
  return <span className="choice-select" ref={root}><button type="button" ref={trigger} id={id} role="combobox" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={listId} aria-activedescendant={open?`${listId}-${active}`:undefined} className="choice-select-trigger" disabled={disabled} onKeyDown={keys} onClick={()=>open?setOpen(false):show()}><span className="choice-select-value">{choice?.symbol&&<span className="choice-symbol" aria-hidden="true">{choice.symbol}</span>}{choice?.label??placeholder}</span><span className="choice-select-key" aria-hidden="true">⌄</span></button>{open&&<span id={listId} role="listbox" aria-label={label} className={`choice-select-menu ${up?'opens-up':''}`} style={{maxHeight:height}}>{options.map((option,i)=><span key={option.value} id={`${listId}-${i}`} role="option" aria-selected={option.value===value} data-active={active===i} className="choice-select-option" onPointerMove={()=>setActive(i)} onMouseDown={e=>e.preventDefault()} onClick={e=>{e.preventDefault();e.stopPropagation();choose(i);}}>{option.symbol&&<span className="choice-symbol" aria-hidden="true">{option.symbol}</span>}<span>{option.label}</span><span className="choice-select-tick" aria-hidden="true">{option.value===value?'✓':''}</span></span>)}</span>}</span>;
}
