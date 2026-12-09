// Shells you've listened to for DISCOVER_AFTER seconds are discovered
// interact with chari to see list of discovered shells
import { shellName } from './addShells.js';

export const DISCOVER_AFTER = 5;   // seconds of listening before shell is discovered
export const discovered = [];      // shells, ordered by recency
const toast = document.getElementById('toast');

export function discover(holder) {
    if (holder.userData.discovered) return;
    holder.userData.discovered = true;
    discovered.push(holder);
    toast.textContent = 'Discovered: ' + shellName(holder);
    toast.style.opacity = 1;
    clearTimeout(discover.timer);
    discover.timer = setTimeout(() => (toast.style.opacity = 0), 2500);
}
