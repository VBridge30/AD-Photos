try{var H=location.hash.slice(1).toLowerCase(),P={monochrome:1,unforced:1,macro:1,story:1,architecture:1,abstract:1,landscape:1,skyshow:1,ukdrift:1};if(P[H]&&/(^|\/)(index\.html)?$/.test(location.pathname))location.replace(H+".html")}catch(e){};
try{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}catch(e){};
try{if(!sessionStorage.getItem("introSeen")&&!matchMedia("(prefers-reduced-motion:reduce)").matches)document.documentElement.classList.add("intro-on")}catch(e){}
