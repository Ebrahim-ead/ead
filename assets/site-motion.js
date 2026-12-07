(function(){
"use strict";
var reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
var supportsVT=typeof document.startViewTransition==="function";

function stagger(){
  var groups=[".article-list-grid",".grid",".book-list-grid",".fgrid",".info3"];
  var step=55,maxDelay=420;
  groups.forEach(function(sel){
    var box=document.querySelector(sel);
    if(!box)return;
    [].slice.call(box.children).forEach(function(el,i){
      var d=Math.min(i*step,maxDelay);
      if(i>=8)d=Math.min((i%8)*step,maxDelay);
      el.style.setProperty("--d",(d/1000)+"s");
      el.style.transitionDelay=(d/1000)+"s";
    });
  });
}

function progress(){
  var bar=document.createElement("div");
  bar.className="m-progress";
  bar.setAttribute("aria-hidden","true");
  bar.style.cssText="position:fixed;left:0;right:0;top:0;pointer-events:none;";
  document.body.appendChild(bar);
  var max=0,y=0,last=0,scheduled=false;
  function measure(){
    y=window.pageYOffset||document.documentElement.scrollTop||0;
    max=document.documentElement.scrollHeight-window.innerHeight;
  }
  function update(){
    scheduled=false;
    var p=max>0?Math.min(1,Math.max(0,y/max)):0;
    if(Math.abs(p-last)<0.0015)return;
    last=p;
    bar.style.transform="scaleX("+p.toFixed(4)+")";
    bar.classList.toggle("on",p>0.005&&max>420);
    bar.style.opacity=p>0.005?"1":"0";
  }
  function scheduleUpdate(){
    if(scheduled)return;
    scheduled=true;
    if(typeof requestAnimationFrame==="function")requestAnimationFrame(update);
    else update();
  }
  window.addEventListener("scroll",function(){measure();scheduleUpdate();},{passive:true});
  window.addEventListener("resize",function(){if((window.pageYOffset||document.documentElement.scrollTop||0)>0||last>0){measure();scheduleUpdate();}},{passive:true});
  if((window.pageYOffset||document.documentElement.scrollTop||0)>0){
    if(typeof requestAnimationFrame==="function")requestAnimationFrame(function(){measure();update();});
    else{measure();update();}
  }
  return function tick(){update();};
}

function header(){
  var bar=document.querySelector("header.top");
  if(!bar)return;
  var stuck=false;
  function apply(){
    var s=(window.pageYOffset||0)>24;
    if(s!==stuck){stuck=s;bar.classList.toggle("m-stuck",s);}
  }
  if((window.pageYOffset||0)>24)apply();
  window.addEventListener("scroll",apply,{passive:true});
}

function theme(){
  if(!supportsVT||reduced.matches)return;
  var btn=document.querySelector("[data-theme-toggle]");
  if(!btn)return;
  var dispatching=false;
  btn.addEventListener("click",function(e){
    if(dispatching||!document.startViewTransition)return;
    e.stopImmediatePropagation();
    e.preventDefault();
    try{
      document.startViewTransition(function(){
        dispatching=true;
        try{btn.dispatchEvent(new MouseEvent("click",{bubbles:true,cancelable:true}));}
        finally{dispatching=false;}
      });
    }catch(err){
      dispatching=true;
      try{btn.dispatchEvent(new MouseEvent("click",{bubbles:true,cancelable:true}));}
      finally{dispatching=false;}
    }
  },true);
}

function boot(){
  stagger();
  progress();
  header();
  theme();
  window.addEventListener("resize",stagger,{passive:true});
}

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);
else boot();

})();
