import type { SVGProps } from 'react';
type Props=SVGProps<SVGSVGElement>;
function Icon({children,...props}:Props){return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{children}</svg>}
export const Arrow= (p:Props)=><Icon {...p}><path d="M4 12h15M13 6l6 6-6 6"/></Icon>;
export const Close= (p:Props)=><Icon {...p}><path d="m6 6 12 12M6 18 18 6"/></Icon>;
export const Info= (p:Props)=><Icon {...p}><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7v.1"/></Icon>;
export const Zoom= (p:Props)=><Icon {...p}><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5M7 10h6M10 7v6"/></Icon>;
export const Share= (p:Props)=><Icon {...p}><path d="M8 12H5v8h14v-8h-3M12 15V3m-4 4 4-4 4 4"/></Icon>;
export const Play= (p:Props)=><Icon {...p}><path d="m8 5 11 7-11 7Z"/></Icon>;
export const Pause= (p:Props)=><Icon {...p}><path d="M8 5v14M16 5v14"/></Icon>;
export const Search= (p:Props)=><Icon {...p}><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></Icon>;
