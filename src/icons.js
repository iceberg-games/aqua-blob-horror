// Ability / button icons. Every slot loads its OWN file: /assets/icons/<key>.png (256x256 PNG, transparent background).
// Right now they are all copies of the glossy bubble placeholder (_placeholder.png). Colin will draw the real ones:
// just replace the file with the same name. A missing file falls back to the placeholder automatically.
export const ICON_DIR = './assets/icons/';
export const PLACEHOLDER = ICON_DIR + '_placeholder.png';
export const iconUrl = key => ICON_DIR + key + '.png';
export function iconImg(key, cls = 'icon') {
  return `<img class="${cls}" src="${iconUrl(key)}" alt="" draggable="false" onerror="this.onerror=null;this.src='${PLACEHOLDER}'">`;
}
