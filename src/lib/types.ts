export type Photo = {
 id: string; place: string; title: string; alt: string; width: number; height: number; color: string;
 sources: Record<string, string>; date: string | null; dateLabel: string;
 camera: { model: string; shutter: string; aperture: string; focal: string; iso: string } | null;
};
export type Place = { id:string; name:string; region:string; country:string; description:string; cover:string; coordinates?:[number,number] };
export type Route = { view:'photographs'|'places'|'making'; mode:'selected'|'index'; place:string; story:string; photo:string; q:string };
export type Navigate = (updates:Partial<Route>, options?:{replace?:boolean; scroll?:boolean})=>void;
export type Story = {
 id:string; label:string; title:string; kind:'stack'|'contact'|'comparison'|'stages'|'setup'; cover:string; description:string;
 note?:string; eyebrow?:string; photoIds?:string[]; offsets?:number[]; labels?:[string,string];
 facts?:{label:string;value:string}[];
 stages?:{photoId:string;label:string;description:string}[];
 video?:{src:string;poster:string;caption:string};
};
