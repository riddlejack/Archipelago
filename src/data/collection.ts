import records from './photos.json';
import type { Photo, Place, Story } from '../lib/types';

export const collection = { name:'Australia', period:'March 2026', intro:'A few places, seen slowly.' };
export const photos = records as Photo[];
export const photoById = Object.fromEntries(photos.map(photo=>[photo.id,photo]));
export const places: Place[] = [
 {id:'apostles',name:'Twelve Apostles',region:'Victoria',country:'Australia',description:'Limestone, sea air, and the long curve of the coast.',cover:'apostles-10',coordinates:[143.104,-38.665]},
 {id:'library',name:'State Library Victoria',region:'Melbourne',country:'Australia',description:'A different kind of landscape. Light, symmetry, and a room full of readers.',cover:'library-03',coordinates:[144.965,-37.81]},
 {id:'mountains',name:'Blue Mountains',region:'New South Wales',country:'Australia',description:'Water moving through stone, ferns, and a forest in the mist.',cover:'mountains-01',coordinates:[150.31,-33.7]},
 {id:'unplaced',name:'Somewhere along the way',region:'Location to be confirmed',country:'',description:'A small trace, waiting for its place in the journey.',cover:'unplaced-01'}
];
export const placeById = Object.fromEntries(places.map(place=>[place.id,place]));
export const editorial = {
 hero:'apostles-09',
 chapters:[
  {title:'Along the coast',place:'apostles',text:'The edge of the continent, in limestone and surf.',images:['apostles-20','apostles-01','apostles-18','apostles-03']},
  {title:'Inside the reading room',place:'library',text:'A pause in Melbourne.',images:['library-03','library-06','library-01']},
  {title:'Following the water',place:'mountains',text:'Into the forest and down to the creek.',images:['mountains-01','mountains-09','mountains-08']}
 ]
};
export const stories: Story[] = [
 {id:'water',label:'Water in motion',title:'Many moments. One frame.',kind:'stack',cover:'mountains-01',description:'Explore what happens when moving water is averaged across a sequence.'},
 {id:'frames',label:'Choosing a frame',title:'Four frames. Twenty-two seconds.',kind:'contact',cover:'apostles-12',description:'The rock stays still. The sea keeps changing. Move between four neighboring frames to see how the shape of the water changes the picture.',photoIds:['apostles-12','apostles-13','apostles-14','apostles-15'],offsets:[0,13,18,22]},
 {id:'edits',label:'Two edits',title:'The same room. A different feeling.',kind:'comparison',cover:'library-03',description:'Two finishes of the same capture. Slide between them to look at how color and contrast change the room.',photoIds:['library-03','library-04'], labels:['Edit A','Edit B'], note:'Both images are edited exports. Their matching capture time and dimensions support this comparison; neither is presented as the unedited original.',facts:[{label:'Place',value:'State Library Victoria'},{label:'Captured',value:'16 March 2026'},{label:'Camera',value:'Nikon D7500'}]}
];
export const studyCounts = [1,2,4,8,16,32,64,128,204];
export const studySource = (count:number)=>`/media/study/mean-${count}.webp`;
export function filterPhotos(place:string, query='') {
 const needle=query.toLocaleLowerCase().trim();
 return photos.filter(p=>(!place||p.place===place)&&(!needle||`${p.title} ${p.alt} ${placeById[p.place]?.name} ${placeById[p.place]?.region} ${p.dateLabel}`.toLocaleLowerCase().includes(needle)));
}
