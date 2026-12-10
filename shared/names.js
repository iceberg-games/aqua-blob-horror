// Kid-safe display names: letters and numbers only, short, basic bad-word filter.
const ADJ = ['Bubbly','Shiny','Sparkly','Speedy','Happy','Brave','Sneaky','Glossy','Aqua','Coral','Misty','Sunny','Lucky','Jolly','Zippy','Fizzy','Swift','Cosmic','Frosty','Minty'];
const NOUN = ['Fish','Blob','Bubble','Shark','Squid','Otter','Crab','Turtle','Jelly','Wave','Pearl','Seal','Dolphin','Guppy','Robot','Star','Comet','Kelp','Puffer','Orca'];
const BAD = ['fuck','shit','bitch','ass','dick','cock','pussy','cunt','fag','nigg','nig','sex','porn','rape','kill','die','damn','hell','crap','piss','slut','whore','nazi','hitler','gay','boob','penis','vagina','poop','butt','idiot','stupid','dumb','hate','kys','gun','drug','weed','retard','tit','anal','cum','suck'];
export function randomName() {
  const r = a => a[Math.floor(Math.random() * a.length)];
  return r(ADJ) + r(NOUN) + Math.floor(Math.random() * 90 + 10);
}
export function cleanName(raw, max = 12) {
  let s = String(raw || '').replace(/[^A-Za-z0-9]/g, '').slice(0, max);
  const low = s.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/\$/g, 's');
  if (s.length < 2 || BAD.some(b => low.includes(b))) return null;
  return s;
}
