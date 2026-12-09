// The few things different parts of the beach need to know about each other.
export const state = {
    menuState: null,        // null (walking), 'opening', 'open' or 'closing' (menu-flow.js)
    held: null,             // the shell you're carrying (carry.js)
    lookHit: null,          // the shell in the middle of the screen, if any (listening.js)
    lookingAtChair: false,  // close to the chair and looking at it (carry.js)
};
