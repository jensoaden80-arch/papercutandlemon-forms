import React from 'react';

// Arrow artwork: Rune Icons Team, Apache-2.0. See assets/RuneIcons-LICENSE.txt.
// The compact viewBox keeps the direction mark inside the tactile key cap.
export function KeySymbol({symbol='→'}){
  if(!['→','↗','←','↓'].includes(symbol))return symbol;
  const rotation=symbol==='←'?180:symbol==='↓'?90:0;
  return <svg className="direction-mark" viewBox="0 0 24 24" fill="none" aria-hidden="true" style={{transform:`rotate(${rotation}deg)`}}><path d="M5 12H19M12 19L19 12L12 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}
