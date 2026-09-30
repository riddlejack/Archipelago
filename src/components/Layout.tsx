import type { ReactNode, MouseEvent } from 'react';
import type { Navigate, Route } from '../lib/types';
import { collection } from '../data/collection';
import { defaults, hrefFor } from '../lib/navigation';
export function NavLink({to,route,navigate,children,className='',...props}:{to:Partial<Route>;route?:Route;navigate:Navigate;children:ReactNode;className?:string;'aria-current'?:'page'|undefined}) {
 const href=hrefFor({...to,photo:''},route);
 function onClick(e:MouseEvent<HTMLAnchorElement>){if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;e.preventDefault();navigate({...defaults,...route,...to,photo:''},{scroll:true});}
 return <a href={href} onClick={onClick} className={className} {...props}>{children}</a>;
}
export function Header({route,navigate}:{route:Route;navigate:Navigate}) {
 return <><a className="skip-link" href="#main">Skip to photographs</a><header className="site-header"><NavLink navigate={navigate} to={{view:'photographs',mode:'selected',place:'',q:''}} className="identity"><span>Jack Riddle</span><span className="identity-label">Photography</span></NavLink><nav aria-label="Main navigation">{(['photographs','places','making'] as const).map(view=><NavLink key={view} navigate={navigate} to={{view,mode:'selected',place:'',q:''}} aria-current={route.view===view?'page':undefined}>{view==='making'?'The making':view==='places'?'Places':'Photographs'}</NavLink>)}</nav></header></>;
}
export function Footer({navigate}:{navigate:Navigate}){return <footer className="site-footer"><span className="footer-signature">Jack Riddle</span><span>{collection.name} · {collection.period}</span><NavLink navigate={navigate} to={{view:'photographs',mode:'index',place:'',q:''}}>Explore the index <span aria-hidden="true">↗</span></NavLink></footer>}
