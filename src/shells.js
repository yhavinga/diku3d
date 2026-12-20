/**
 * What a room is built as, read from its own words: open to the sky or
 * walled (`isOpenAir`, at the end), and what a walled one is walled in.
 *
 * Every room with walls used to come out as the same box -- the stone kit, or
 * plaster and boards -- whatever it said it was. The prose is a construction
 * drawing: "You are in a natural cave", "a dark burial chamber beneath a large
 * tomb stone", "The cafe is built from large logs", "You can see burned walls,
 * the floorstones are fiery red", "Dark smoke-stained stones arch over". The
 * name says it more often than the description does, and the sector code says
 * it almost never (the tombs are CITY), so the words decide and the sector is
 * not consulted at all.
 *
 * Pure -- no three.js -- so tools/shell-check.mjs can run the vocabulary over
 * all 45 stock areas in node. Every word here was kept or dropped by that
 * count; the NOT lists are as load-bearing as the matches.
 *
 * Kinds:
 *  - `cave`: bare rock somebody found rather than built. `vast` when the prose
 *    says the walls are out of sight.
 *  - `tomb`: a burial chamber -- a low stone vault, niches in the walls.
 *  - `vault`: a stone room that the prose says is arched: a laboratory, a
 *    cellar, a crypt-like hall that nobody is buried in.
 *  - `dungeon`: a jail, a cell, a torture chamber. Damp stone, iron in it.
 *  - `lair`: a room something has burned out -- scorched walls, a floor hot
 *    enough to glow.
 *  - `log`: a room the prose says is built of logs.
 *  - `panelled`: an office, a waiting room, a council chamber -- the town's
 *    civic rooms, panelled to the dado and plastered above it.
 *  - `well`: a room built round a well shaft.
 *  - `farmhouse`, `inn`: the Shire's two other kinds of house besides a smial,
 *    which build.js already reads for itself by name.
 *  - `smial`: only ever inherited -- Bag End's "Bedroom" and "Pantry" are the
 *    rooms of a hole in a hill, and say so only by the door they share with it.
 */

import { SECTOR, ROOM_INDOORS, EX_ISDOOR, REVERSE_DIR } from './are.js';

// A cave named as one, or one the prose says is natural. `cave` alone in the
// description is not enough: "the cave entrance is to the north" is a room
// that can see one. Named `den` and `grotto` are left to build.js's ROCK_CAVE,
// which already dresses them in rock.
const CAVE_NAME = /\b(caves?|cavern|caverns|grotto)\b/i;
const CAVE_PROSE = /\b(natural cave|in a (?:big |small |large )?(?:natural )?cave|cave-like|inside (?:the|a) cave|small cavern|large cave|big natural cave)\b/i;
// "Outside a cave", "Cave entrance" with the sky over it, "the cave mouth" are
// rooms at a cave, and the web-cave of Haon Dor is made of web, not rock.
const CAVE_NOT = /\b(outside|entrance to the|before the|web|mouth)\b/i;
/** "The walls and ceiling seem miles away." */
const VAST = /\b(miles away|overwhelms you|enormous cavern|huge cavern|vast cavern|immense cavern|giant cave|very large cavern|ceiling (?:is )?(?:lost|far) (?:in|above))\b/i;

const TOMB = /\b(tombs?|crypts?|burial chamber|sepulchre|mausoleum|catacombs?|ossuary|barrow)\b/i;
// A tomb in the name of a street, a yard or a gate is outside one.
const TOMB_NOT = /\b(road|street|path|gate|yard|entrance|outside|before|graveyard|garden|hill)\b/i;

const VAULT = /\b(laborator(?:y|ies)|alchemist|cellars?|wine cellar|undercroft|vaulted|stones arch over|arched (?:stone )?ceiling|vaulted ceiling)\b/i;

const DUNGEON = /\b(jail|gaol|prison|dungeons?|cell ?block|torture ?room|torture chamber|tortureroom|oubliette|holding cell)\b/i;
// "the jail is to the north" is a guard room; a name decides first.
const DUNGEON_PROSE = /\b(rusty chains|in chains|shackles|manacles|damp and humid jail|dark and humid jail)\b/i;

// "There are flames surrounding you": a room on fire now is one the fire has scorched.
const SCORCHED = /\b(burned walls|burnt walls|scorched|charred walls|fiery red|walls are blackened|burned room|burnt room|flames surrounding)\b/i;

const LOGS = /\b(built (?:from|of) (?:large |heavy |huge |rough )?logs|made (?:entirely )?(?:from|of) (?:heavy |large |huge |rough )?logs|log cabin|log house|log walls)\b/i;

const CIVIC = /\b(office|waiting room|town hall|reception|head ?quarters|council|court ?room|study|library|archives?|guild ?hall|audience chamber)\b/i;
// A "post office" in some area is a shop; "reception" at the Grunting Boar is
// defunct and dusty but still a reception. Rooms named for a street keep out.
const CIVIC_NOT = /\b(street|road|lane|square|yard|shop|store)\b/i;

const WELL = /\bold well\b|\bwell house\b|\bwellhouse\b/i;

const FARM = /\b(gamgee|farm(?:house|stead)?|cottage|homestead)\b/i;
const INN = /\b(inn|tavern|pub|alehouse|green dragon|ivy bush)\b/i;

/**
 * "The walls and ceiling seem miles away": #5011 is not drawn in a ten metre
 * box. Offsets in metres from the room's centre to the inner faces of its
 * walls (x east, z south). The way up is a flight against the west wall of
 * the box and rises under the room above (#5010 sits right over the centre),
 * so everything east and south of the centre stays inside what that floor
 * covers and the cavern opens out to the west and north, where nothing is
 * built at this level for six cells in any direction (build.js checks, and
 * throws if a neighbour ever turns up). game.js and server/world.mjs count a
 * body in the room by these walls and not by the box's.
 */
const MILES_AWAY = /\bwalls and ceiling seem miles away\b/i;
export const GREAT_CAVERN = { x0: -25, x1: 7.5, z0: -17, z1: 7.5 };
export function greatCavern(room) {
  const shell = shellFor(room);
  return shell && shell.kind === 'cave' && shell.vast && MILES_AWAY.test((room.description || '').replace(/\s+/g, ' ')) ? GREAT_CAVERN : null;
}

export const SHELL_KINDS = ['cave', 'tomb', 'vault', 'dungeon', 'lair', 'log', 'panelled', 'well', 'farmhouse', 'inn', 'smial'];

/**
 * The shell a walled room is built as, or null for the ordinary one. Only
 * asked of rooms that have walls; open ground never gets here.
 */
export function shellOf(room) {
  const name = room.name || '';
  const text = (room.description || '').replace(/\s+/g, ' ');
  const both = `${name} ${text}`;
  const vast = VAST.test(both);

  if (SCORCHED.test(both) && !/\b(fireplace|hearth|forge|kitchen)\b/i.test(name)) return { kind: 'lair' };
  if (TOMB.test(name) && !TOMB_NOT.test(name)) return { kind: 'tomb' };
  if (/\bburial chamber\b/i.test(text)) return { kind: 'tomb' };
  if (DUNGEON.test(name) || (DUNGEON_PROSE.test(text) && !CIVIC.test(name))) return { kind: 'dungeon' };
  if ((CAVE_NAME.test(name) && !CAVE_NOT.test(name)) || CAVE_PROSE.test(text)) {
    if (!/\bweb\b/i.test(both)) return { kind: 'cave', vast };
  }
  if (LOGS.test(text) || /\blog cabin\b/i.test(name)) return { kind: 'log' };
  if (WELL.test(name)) return { kind: 'well' };
  if (VAULT.test(name) || /\b(stones arch over|vaulted ceiling|arched ceiling)\b/i.test(text)) return { kind: 'vault' };
  if (room.areaFile === 'shire.are') {
    if (FARM.test(name)) return { kind: 'farmhouse' };
    if (INN.test(name)) return { kind: 'inn' };
  }
  if (CIVIC.test(name) && !CIVIC_NOT.test(name)) return { kind: 'panelled' };
  return null;
}

const SMIAL = /\b(smial|bag ?end|halfling hole)\b/i;
const shells = new WeakMap();

/**
 * Every walled room's shell, once per world, with the one thing a room cannot
 * say about itself: the Shire's back rooms are dug into the same hill as the
 * smial whose door they open off, so a room with no words of its own next to
 * one is part of it. `walled` is build.js's own answer to "has this walls".
 */
export function classifyShells(world, walled) {
  for (const room of world.rooms.values()) {
    if (!walled(room)) { shells.set(room, null); continue; }
    shells.set(room, shellOf(room));
  }
  for (const room of world.rooms.values()) {
    if (room.areaFile !== 'shire.are' || shells.get(room) || !walled(room) || SMIAL.test(room.name)) continue;
    if (/\b(tunnel|intersection|post|office|store|shop|inn|mill)\b/i.test(room.name)) continue;
    const next = room.exits.filter(Boolean).map((e) => world.rooms.get(e.to)).filter(Boolean);
    if (next.some((r) => SMIAL.test(r.name) && walled(r))) shells.set(room, { kind: 'smial' });
  }
}

/** The shell `classifyShells` chose, or what the room says if it was never asked. */
export const shellFor = (room) => (shells.has(room) ? shells.get(room) : shellOf(room));

// -------------------------------------------------------------- attributes ----

/**
 * What a room says its shell is made of, beyond the kind: the shape of its
 * plan, what its walls, floor and ceiling are and what colour, what its doors
 * are, how deep the water in it is, what is on its walls. "You are in a
 * octagonal room with smooth purple stone walls. The floor is made from black
 * stone. In the western wall you see a large black stone door." Each clause is
 * a construction note, and the room used to be square red brick with a pine
 * door.
 *
 * Same rules as the kinds: pure, read from the room's own sentences, and every
 * word kept by what it takes across the 45 areas (tools/shell-check.mjs
 * --attrs). A material word counts only when it is *the surface's* -- "smooth
 * purple stone walls", "the floor is made from black stone" -- never an
 * object's that happens to be near one: "a marble throne carved into the
 * wall", "golden tapestries drape the walls", "the purple robe".
 *
 * Returns null for a room that says nothing, else
 *   { plan, wall, floor, ceil, doors[4], water, gore, marks, named, mound, why[] }
 * where a surface is { material, colour, smooth } in the prose's own words
 * (build.js turns them into recipes), a door { material, colour }, water
 * { depth (m), stuff: 'water' | 'mud' }, gore { walls, floor }, marks
 * { kind: 'mural' | 'faces' | 'writing', subject, texts[] }.
 */

// Colour words, as the prose uses them of stone and paint.
const COLOUR = 'purple|violet|black|jet-black|white|milky white|red|deep red|crimson|blue|green|yellow|grey|gray|golden|dark|pale';
// Not `mud`: Mud School's exits are keyworded "door mud", and mud underfoot
// is the water reader's business.
const MATERIAL = 'living wood|stone|rock|marble|granite|obsidian|basalt|slate|ice|crystals?|wooden|wood|oak|oaken|pine|brick|earthen|earth|gold|silver|iron|steel|metal|glass|ivory';
const FINISH = 'smooth|polished|rough|bare|cold|damp|wet|ancient|old|huge|large|heavy|solid|sturdy|thick|great|stout|tall|low|massive|small|carved|plain|dressed';
// An adjective run in front of a noun: "large black stone", "smooth purple stone".
const RUN = `(?:(?:${FINISH}|${COLOUR}|very|pure|solid)[\\s,-]+)*`;
const SURFACE_OF = new RegExp(`\\b(${RUN})(${MATERIAL})[\\s-]+(walls?|floors?|ceilings?)\\b`, 'i');
const SURFACE_IS = new RegExp(`\\b(walls?|floors?|ceilings?)(?:\\s+(?:here|of (?:the|this) (?:room|cavern|cave|hall|chamber|tunnels?)))?\\s+(?:are|is)\\s+(?:all\\s+|entirely\\s+|completely\\s+)?(?:made|built|carved|constructed|hewn|cut)?\\s*(?:out\\s+)?(?:of|from)\\s+(?:the\\s+|a\\s+)?(${RUN})(${MATERIAL})\\b`, 'i');
const SURFACE_COLOUR = new RegExp(`\\b(walls?)(?:\\s+here)?\\s+(?:are|is)\\s+(?:\\([^)]*\\)\\s+)?(?:a\\s+)?(${COLOUR})(?:\\s+colou?r)?\\b(?![\\s-]+(?:${MATERIAL}))`, 'i');
const BUILT_OF = new RegExp(`\\b(?:constructed|built|made)\\s+(?:entirely\\s+)?(?:from|of|out of)\\s+(?:giant\\s+|huge\\s+|large\\s+|massive\\s+)?(${MATERIAL})\\s+(?:blocks|slabs)\\b`, 'i');
const ICE_COAT = /\b(?:thick with ice|layers of ice on the walls?|walls? (?:are |is )?(?:covered|coated|encrusted) (?:with|in) ice)\b/i;
// The object the material belongs to, when it is not the room's: a throne
// carved into the wall, tapestries on it, anything seen somewhere else.
const SURFACE_NOT = /\b(?:throne|tapestr\w*|banners?|shelves|mirror|cabinet|altar|statue|pillars?|columns?|stairs?|staircase|steps)\b[^.]{0,30}$|\bto the (?:north|south|east|west)\b[^.]{0,12}$|\b(?:outside|beyond|through|you see|you can see)\b[^.]{0,20}$/i;

const DOOR = new RegExp(`\\b(${RUN})(${MATERIAL}|${COLOUR})(?:[\\s-]+(?:${MATERIAL}))?[\\s-]+(?:double\\s+)?doors?\\b`, 'i');
const DIR_WORD = { north: 0, east: 1, south: 2, west: 3 };

/** Depth of the water or mud a room says you stand in, up the body. */
const DEPTH = [
  [/\b(?:neck|chin|shoulders|swimming|swim|holding (?:you|your) breath|under water)\b/i, 1.45],
  [/\b(?:chest)\b/i, 1.25],
  [/\b(?:waist|hips|thighs)\b/i, 0.95],
  [/\bknees?\b|\bknee[- ]deep\b/i, 0.5],
  [/\b(?:ankles?|ankle[- ]deep|wet feet|floor is (?:completely )?covered (?:with|in|by) (?:yucky )?water)\b/i, 0.14],
];
const IN_WATER = /\b(?:standing in water|stand in water|in water (?:up )?to|water (?:you're|you are) in|water to your|wading|swimming|swim in|you have wet feet|floor is (?:completely )?covered (?:with|in|by) (?:yucky )?water|under water in|holding (?:you|your) breath|in water up)\b/i;
const IN_MUD = /\b(?:mud|something that resembles mud)\b[^.]{0,40}\b(?:knees?|thighs|hips|ankles|waist)\b|\b(?:knees?|thighs|hips|ankles|waist)\b[^.]{0,30}\bmud\b/i;

// Blood said to be on the walls or the floor, as a fact of the room. Not the
// altar's, not "blood-red", not stalactites that "resemble dripping blood".
const GORE_WALLS = /\b(?:blood|gore)\b[^.]{0,40}\bwalls?\b|\bwalls?\b[^.]{0,30}\b(?:blood|gore)\b|\bblood everywhere\b/i;
const GORE_FLOOR = /\bblood (?:and gore )?is ankle deep\b|\bblood(?:y)? (?:stains|pools?)\b[^.]{0,30}\bfloor\b|\bfloor\b[^.]{0,30}\bblood\b|\bblood and gore are everywhere\b|\bblood everywhere\b/i;
const GORE_NOT = /\bresembl\w*|\baltar\b|\bblood[- ]?(?:red|shot|thirsty|lust|curdling)\b|\btrail of blood\b|\bstained the grass\b/i;

// Painting on the walls themselves, as against a picture hanging on one.
const MURAL = /\bwall paintings\b|\bmurals?\b|\bfrescoe?s?\b|\bwalls (?:are|is) (?:covered|painted) (?:in|with|by) (?:\w+ )?paintings\b/i;
const MURAL_NOT = /\bhang\w*\b|\bframed?\b/i;
const FACES = /\bdrawings? of faces\b|\bfaces? (?:drawn|painted|scratched) (?:on|into) the walls?\b/i;
// "Some letters have been written on the wall here"; "one of them looks like
// he has written something at the wall" (an extra description, #7284).
const WRITING = /\b(?:writing|words|letters|runes)\s+(?:on|in|at|upon)\s+the\s+wall\b|\bspray-painted on the wall\b|\bscrawled on the wall\b|\b(?:letters|words|runes)\b[^.]{0,30}\b(?:written|painted|carved|scratched)\s+(?:on|into|at)\s+the\s+wall\b|\bwritten something (?:at|on) the wall\b/i;

const TREE = /\b(?:inside (?:of )?(?:the|this|a) (?:great |huge |hollow(?:ed)? |giant |old )?tree|hollow(?:ed)? (?:out )?(?:tree|trunk))\b/i;
const ROOT = /\broots? of the tree hollowed\b|\bhollowed(?:-| )out roots?\b/i;
const MOUND = /\bmound upon which the temple is built\b|\btemple (?:is built|stands) (?:up)?on (?:a|the) (?:huge |great |large )?mound\b/i;

const sentences = (text) => String(text || '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).filter((s) => s.trim());
const colourOf = (run) => (run.match(new RegExp(`\\b(${COLOUR})\\b`, 'i')) || [])[1]?.toLowerCase() ?? null;
const smoothOf = (run) => /\b(smooth|polished)\b/i.test(run);
const normMaterial = (m) => {
  const w = m.toLowerCase();
  if (/^crystal/.test(w)) return 'crystal';
  if (w === 'wooden' || w === 'oak' || w === 'oaken' || w === 'pine') return 'wood';
  if (w === 'earthen') return 'earth';
  if (w === 'rock') return 'stone';
  if (w === 'steel' || w === 'metal') return 'iron';
  return w;
};
const surfaceKey = (noun) => (/^wall/i.test(noun) ? 'wall' : /^floor/i.test(noun) ? 'floor' : 'ceil');

/** Which wall a sentence puts a door in: "in the western wall", "to the north", "leads east". */
function doorWall(s, index) {
  const after = s.slice(index);
  const before = s.slice(0, index);
  const m = after.match(/\b(?:to the|to your|leads?|lead|is to the|can be seen to the|stands in the)\s+(north|south|east|west)(?:ern)?\b/i)
    || before.match(/\b(?:in|on) the (north|south|east|west)(?:ern)? wall\b/i)
    || before.match(/\bto (?:the|your) (north|south|east|west)\b/i)
    || after.match(/\b(north|south|east|west)(?:ern)? wall\b/i);
  return m ? DIR_WORD[m[1].toLowerCase()] : -1;
}

export function readShell(room) {
  const name = room.name || '';
  const text = (room.description || '').replace(/\s+/g, ' ');
  const out = {
    plan: null, wall: null, floor: null, ceil: null, doors: [null, null, null, null],
    water: null, gore: null, marks: null, named: null, mound: false, why: [],
  };
  const note = (what, s) => out.why.push(`${what}: ${s.length > 90 ? `${s.slice(0, 87)}...` : s}`);
  const setSurface = (key, material, run, s) => {
    if (out[key]) return;
    out[key] = { material: normMaterial(material), colour: colourOf(run), smooth: smoothOf(run) };
    note(key, s);
  };

  for (const s of [name, ...sentences(text)]) {
    // Plan.
    if (!out.plan) {
      if (/\b(?:octagonal|eight-sided)\b/i.test(s)) { out.plan = 'octagon'; note('plan', s); }
      else if (/\b(?:round|circular) (?:room|hall|chamber)\b|\b(?:room|hall|chamber) is (?:round|circular)\b|\bcircular in shape\b/i.test(s)) {
        out.plan = 'round'; note('plan', s);
      }
    }
    // Surfaces, "smooth purple stone walls".
    let m = s.match(SURFACE_OF);
    if (m && !SURFACE_NOT.test(s.slice(0, m.index))) setSurface(surfaceKey(m[3]), m[2], m[1], s);
    // "The floor is made from black stone."
    m = s.match(SURFACE_IS);
    if (m && !SURFACE_NOT.test(s.slice(0, m.index))) setSurface(surfaceKey(m[1]), m[3], m[2], s);
    // "The walls are (surprise!) blue", "a milky white color".
    m = s.match(SURFACE_COLOUR);
    if (m && !out.wall) { out.wall = { material: null, colour: m[2].toLowerCase(), smooth: false }; note('wall', s); }
    // "Constructed from giant marble blocks."
    m = s.match(BUILT_OF);
    if (m) setSurface('wall', m[1], '', s);
    if (ICE_COAT.test(s)) setSurface('wall', 'ice', '', s);
    if (/\bwhole room is carved out of\b/i.test(s)) {
      const mm = s.match(new RegExp(`carved out of (?:pure )?(${MATERIAL})`, 'i'));
      if (mm) for (const k of ['wall', 'floor', 'ceil']) setSurface(k, mm[1], '', s);
    }

    // Doors, and the wall they are in.
    m = s.match(DOOR);
    if (m && !/\bdoorway\b/i.test(m[0])) {
      const dir = doorWall(s, m.index);
      const words = `${m[1]} ${m[2]} ${m[0]}`;
      const mat = words.match(new RegExp(`\\b(${MATERIAL})\\b`, 'i'));
      const door = { material: mat ? normMaterial(mat[1]) : null, colour: colourOf(words) };
      if (dir >= 0 && (door.material || door.colour) && !out.doors[dir]) { out.doors[dir] = door; note(`door ${'NESW'[dir]}`, s); }
    }

    // Water or mud, and how far up.
    const wet = IN_WATER.test(s);
    const mud = IN_MUD.test(s);
    // "To the south the floor is covered with yucky water" is the next room.
    if (!out.water && (wet || mud) && !/\bto the (?:north|south|east|west)\b|\bhalf of the floor\b/i.test(s)) {
      const hit = DEPTH.find(([re]) => re.test(s));
      if (hit) { out.water = { depth: hit[1], stuff: mud && !wet ? 'mud' : 'water' }; note('water', s); }
    }

    // Blood.
    if (!GORE_NOT.test(s)) {
      const walls = GORE_WALLS.test(s); const floor = GORE_FLOOR.test(s);
      if (walls || floor) {
        out.gore = { walls: walls || !!out.gore?.walls, floor: floor || !!out.gore?.floor };
        note('gore', s);
      }
    }

    // What is on the walls.
    if (!out.marks && MURAL.test(s) && !MURAL_NOT.test(s)) {
      const subject = (s.match(/\b(?:picturing|depicting|show(?:ing)?|of)\s+([^.]+)/i) || [])[1] || '';
      out.marks = { kind: 'mural', subject, texts: [] }; note('marks', s);
    } else if (!out.marks && FACES.test(s)) {
      out.marks = { kind: 'faces', subject: s, texts: [] }; note('marks', s);
    } else if (!out.marks && WRITING.test(s)) {
      out.marks = { kind: 'writing', subject: '', texts: [] }; note('marks', s);
    }

    if (!out.named && (TREE.test(s))) { out.named = 'tree'; note('named', s); }
    else if (!out.named && ROOT.test(s)) { out.named = 'root'; note('named', s); }
    if (MOUND.test(s)) { out.mound = true; note('mound', s); }
  }

  // Writing the room only mentions when you look at something in it.
  if (!out.marks) {
    for (const e of room.extra || []) {
      const s = sentences(e.description).find((x) => WRITING.test(x));
      if (s) { out.marks = { kind: 'writing', subject: '', texts: [] }; note('marks', s); break; }
    }
  }
  // What the writing says, if the room lets you read it.
  if (out.marks && out.marks.kind === 'writing') {
    for (const e of room.extra || []) {
      if (!/\b(writing|wall|words|runes|letters)\b/i.test(e.keyword)) continue;
      const quoted = String(e.description).match(/'([^']+)'/g);
      if (quoted) out.marks.texts.push(...quoted.map((q) => q.slice(1, -1)));
    }
  }
  // A door the exit itself names: "door stone", "door wooden".
  (room.exits || []).forEach((exit, dir) => {
    if (!exit || dir > 3 || out.doors[dir] || !exit.keyword) return;
    const words = `${exit.keyword} ${exit.description || ''}`;
    const mat = words.match(new RegExp(`\\b(${MATERIAL})\\b`, 'i'));
    if (!mat || !/\bdoor\b/i.test(exit.keyword)) return;
    out.doors[dir] = { material: normMaterial(mat[1]), colour: colourOf(words) };
    note(`door ${'NESW'[dir]}`, `exit keyword '${exit.keyword}'`);
  });
  // The tree's own door is "carved beautifully" out of it.
  if (out.named === 'tree') {
    (room.exits || []).forEach((exit, dir) => {
      if (exit && dir < 4 && !out.doors[dir]) out.doors[dir] = { material: 'living wood', colour: null };
    });
  }
  return out.why.length ? out : null;
}

const attrsOf = new WeakMap();
/** `readShell`, once per room. */
export function shellAttrs(room) {
  if (!attrsOf.has(room)) attrsOf.set(room, readShell(room));
  return attrsOf.get(room);
}

// ------------------------------------------------------- open or walled ----
//
// Whether a room has walls round it at all, and in which of its area's own
// styles it is built. These are build.js's questions; they live here, with
// no three.js in them, because the game server asks the first one too
// (server/world.mjs holds a step to the walls of a walled room) and cannot
// load build.js.

const OUTDOOR = new Set([
  SECTOR.CITY, SECTOR.FIELD, SECTOR.FOREST, SECTOR.HILLS,
  SECTOR.MOUNTAIN, SECTOR.WATER_SWIM, SECTOR.WATER_NOSWIM, SECTOR.DESERT, SECTOR.AIR,
]);

export const isOutdoor = (room) => OUTDOOR.has(room.sector) && !(room.flags & ROOM_INDOORS);

/**
 * Country the mud sectored as town. Miden'nir's "The Plains" -- "a vast
 * desolate place where the wind can howl undisturbed" -- and "The Lane",
 * "lined on both sides by tall, stately trees", are CITY like the streets of
 * Midgaard next door, and were built as streets: a stone frontage and a gate
 * lodge on the plains, two rows of town houses along a tree-lined lane. The
 * words win over the sector, as they do for the bog and the canopy.
 *
 * Measured over all 45 stock areas, CITY and not INDOORS: these take exactly
 * #3500/#5365 (the plains) and #3501/#5363 (the lane), Old Thalos carrying a
 * copy of each. What they must not take is as load-bearing. `avenue` alone
 * takes Emerald Avenue and the neighborhood's avenues, which are streets;
 * `field`/`plains`/`desolate` anywhere in the prose take the East Gate ("the
 * plains stretch out in the distance"), a Thalos watchtower, the end of Impy
 * Way, the Shire's pig pen and the Cross Roads ("to the north is a very
 * desolate ...") -- every one of them pointing at country, none standing in
 * it. So the name, or the prose saying *you are* on it.
 *
 * Only what is built reads this (`sectorOf`); the rules keep the mud's sector.
 */
const COUNTRY_NAME = /\b(plains|meadows?|moors?|moorland|heath|grassland|prairie|steppe)\b/i;
const COUNTRY_SELF = /\byou are (?:standing |walking |strolling )?(?:on|in|across|upon) (?:the |a |an )?(?:vast |open |wide |grassy )*(?:plains?|fields?|meadows?|moors?|heath|grassland|prairie|steppe)\b/i;
const AVENUE = /\blined (?:on both sides )?(?:by|with) [^.]{0,30}\btrees\b|\btree-lined\b|\bshady lane\b/i;
export const isTreeLined = (room) => room.sector === SECTOR.CITY && !(room.flags & ROOM_INDOORS) && AVENUE.test(room.description);
const isCountryside = (room) => room.sector === SECTOR.CITY && !(room.flags & ROOM_INDOORS)
  && (COUNTRY_NAME.test(room.name) || COUNTRY_SELF.test(room.description) || AVENUE.test(room.description));
/** The sector a room is *built* as. */
export const sectorOf = (room) => (isCountryside(room) ? SECTOR.FIELD : room.sector);

/** The sewer under the town, which build.js dresses by its own words. */
export const isSewer = (room) => room.areaFile === 'sewer.are';

/**
 * East of the town the river goes into the mountains through a hole in the
 * wall, and comes out -- past an underground lake, caves, a fungus temple --
 * on the edge of a desert with a nomads' oasis in it. Keyed by area, and then
 * by the rooms' own words, five ways:
 *
 *  - `cave`: everything the mud calls INDOORS that is not a tent. The river's
 *    tunnels, the lake, the caverns: the sewer's cave treatment -- rock lining,
 *    no sky in the lighting -- and, because these are at street level and not
 *    under it, a mountain over them (`buildMassif`).
 *  - `desert`: "A vast desert stretches for miles": sand, and dunes out past
 *    the rooms (`buildSandSea`).
 *  - `camp`: the oasis -- "this small group of desert nomads has stopped ...
 *    beside this beautiful oasis" -- palms, water, the tents seen from outside.
 *  - `tent`: "Inside a small tent", "The main tent": a room whose walls and
 *    roof are cloth.
 *  - `ledge`: "the wind-swept ledge ... this canyon is about a half a kilometer
 *    deep": rock underfoot at the edge of a drop.
 */
export const isEastern = (room) => room.areaFile === 'eastern.are';
const EAST_TENT = /\btents?\b/i;
const EAST_CAMP = /\b(camp|camels?|oasis)\b/i;
const EAST_LEDGE = /\bledge\b/i;
export const eastStyle = (room) => {
  if (!isEastern(room)) return null;
  if (EAST_TENT.test(room.name)) return 'tent';
  if (EAST_CAMP.test(room.name)) return 'camp';
  if (EAST_LEDGE.test(room.name)) return 'ledge';
  if (sectorOf(room) === SECTOR.DESERT || /\bsand\b/i.test(room.name)) return 'desert';
  if (room.flags & ROOM_INDOORS) return 'cave';
  return 'desert';
};

/** Anywhere that lights itself and dresses itself from its prose, with no sky in it. */
export const isDeep = (room) => isSewer(room) || eastStyle(room) === 'cave';

/**
 * Raff's neighborhood, keyed by area like the Shire and the sewer, because it
 * is a different kind of place rather than a different kind of room: the same
 * town, gone bad. Inside the area the prose decides, room by room -- "All the
 * shops and homes have been boarded up and abandoned", "Everywhere you look
 * you see signs of recent violence. Patches of blood lie everywhere", "The
 * remains of the magic shop", "This is the section of town between the two
 * gang's territories. This is usually where the violence starts."
 *
 *  - `nml`: No Man's Land. Its ten rooms are sectored HILLS, which built them
 *    grass ridges and rock kerbs; they are a burnt-out strip of town, open
 *    and wider than a street, rubble and barricades at both ends.
 *  - `ruin`: "The remains of", "What is left of", "what USED to be the
 *    armory". Walled, but the roof and the floors above are gone: the ruin_
 *    kit from tools/blender/hood.py, ash underfoot, the sky over it.
 *  - `court`: the courtyards, flagged INDOORS and described as open ground
 *    with the plants dead in them. The words win, as they do for the desert.
 *  - `lot`, `plaza`, `park`: the over-grown lot, Dracolich Plaza, Khan Park.
 *  - `lair`: the warehouse the gang leader runs things from, and the chapel.
 *  - `wall`: Wall Road, "along the inside of the wall surrounding the city".
 *  - `street` and `room` for the rest.
 */
export const isHood = (room) => room.areaFile === 'hood.are';
const HOOD_NML = /\bno man'?s land\b/i;
const HOOD_RUIN = /\b(remains of|what is left of|used to be the)\b/i;
const HOOD_COURT = /\bcourtyard\b/i;
const HOOD_PLAZA = /\bplaza\b/i;
const HOOD_LOT = /\bover-?grown\b/i;
const HOOD_LAIR = /\b(warehouse|chapel)\b/i;
export const hoodStyle = (room) => {
  if (!isHood(room)) return null;
  const { name } = room;
  if (HOOD_NML.test(name)) return 'nml';
  if ((room.flags & ROOM_INDOORS) && HOOD_RUIN.test(`${name} ${room.description}`)) return 'ruin';
  if (HOOD_COURT.test(name)) return 'court';
  if (HOOD_PLAZA.test(name)) return 'plaza';
  if (isPark(room)) return 'park';
  if (HOOD_LOT.test(name)) return 'lot';
  if (HOOD_LAIR.test(name)) return 'lair';
  if (/^wall road$/i.test(name)) return 'wall';
  return (room.flags & ROOM_INDOORS) ? 'room' : 'street';
};

/**
 * A park by the name the mud gives it -- "Small path through the park",
 * "Park Entrance" -- and not a road that runs past one (build.js plants it).
 */
const PARK = /\bpark\b/i;
const PARK_IS_A_ROAD = /\b(road|street|avenue|lane)\b/i;
export const isPark = (room) => isOutdoor(room) && PARK.test(room.name) && !PARK_IS_A_ROAD.test(room.name);

/**
 * FOREST plus ROOM_INDOORS is the mud saying "no sky", not "inside a building".
 * Haon Dor's deep, dark forest is under the canopy -- "the crowns of the trees
 * must be very dense, as they leave the forest floor in utter darkness" -- and
 * 44 of the default world's 68 forest rooms carry the flag. Built as interiors
 * they came out as stone boxes with a ceiling and a roof standing in a wood.
 *
 * `isOutdoor` still answers no for them, and that is the right answer: it is
 * what keeps the rain and the open-air ambience off under a canopy. What
 * changes is only the geometry, so the two questions are now separate.
 */
// The sector says forest, but six of Haon Dor's INDOORS rooms are named
// caves, an underground hallway, a temple, the inside of a tree -- real
// interiors that happen to sit in a forest area. The name wins over the
// sector code, the same move readFittings and the park already make.
// The plurals and the rest of the burrow's words: "The many tunnels", "The
// maze", "The hole", "The secret chamber" are Moria's -- FOREST and INDOORS
// like Haon Dor's trails, and planted as a wood under rock, a fir standing in
// a tunnel -- and "A Ladder", "A Hole" the gnomes', "Darker Caves" the
// canyon's. Over all 45 areas this takes no room that reads as forest.
const CANOPY_NOT = /\b(caves?|underground|temple|hall|inside|web|tunnels?|hole|maze|passage|chamber|ladder)\b/i;
/**
 * A room that says it is *outside* one is not inside one. "Outside a cave in
 * the deep, dark forest" is the mouth of the Green Dragon's cave -- a path end
 * under the same crowns as the forty-four rooms around it, with the cave
 * itself the room to the north -- and `cave` in its own name was building it a
 * brick box with a plank ceiling 5.2 m over the middle of a wood.
 *
 * Checked over all 45 stock areas, which is the only way to ship a word here:
 * of the 45 FOREST+INDOORS rooms `CANOPY_NOT` currently calls interiors --
 * Moria's thirty-odd tunnels, the spider web, the Green Dragon's cave itself,
 * the great tree, the cultist temple -- exactly one says `outside`, and it is
 * #6142. `entrance to` and `before` were tried alongside it and dropped:
 * across the world they take "Entrance to the Crypt", "Entrance to the High
 * Tower" and "Standing before the throne", all of them genuinely indoors.
 */
const CANOPY_OUTSIDE = /\boutside\b/i;
// Not the sewer. Twenty-six of its drains are sectored FOREST -- "The sewer
// drain.", "The strange sewer" -- and every one carries ROOM_INDOORS, so the
// canopy test took them for Haon Dor and planted firs seven metres under the
// Dump.
const canopyNamed = (room) => room.sector === SECTOR.FOREST && !isOutdoor(room) && !isDeep(room)
  && (CANOPY_OUTSIDE.test(room.name) || !CANOPY_NOT.test(room.name));
export const isCanopy = (room) => canopyNamed(room) && !enclosedForest.has(room);
/**
 * A wood is somewhere you can walk out of. A room the words let through is
 * still an interior if no way out of it reaches open ground or another room
 * that reads as forest: Moria's "At the sand bar" is wordless, and its only
 * exit is the underground river -- it grew a fir under the mountain. One hop,
 * by the words alone, so the answer does not depend on the order rooms come
 * in. Over the stock areas this takes that sand bar, a dark room in the
 * wyvern's tower, and one "Lost in the Mist" whose neighbours are all built
 * as interiors already.
 */
const enclosedForest = new WeakSet();
export function classifyCanopy(world) {
  for (const room of world.rooms.values()) {
    if (!canopyNamed(room)) continue;
    const open = room.exits.some((exit) => {
      const next = exit && world.rooms.get(exit.to);
      return next && (isOutdoor(next) || canopyNamed(next));
    });
    if (!open) enclosedForest.add(room);
  }
}

/** No walls, no ceiling, no roof -- whatever the mud says about the sky. */
// "Strange Glowing Sand" is INDOORS by its flags and "a vast desert" by its
// words; the words win, as they do for the canopy.
// The neighborhood's courtyards likewise: INDOORS, and "once it was the
// courtyard of a beautiful building complex ... the plants all died".
/**
 * A building the mud left open to the sky. Thalos' "A small guard house"
 * ("this small shack still stands guarding the entrance"), its "Tavern of the
 * Sun" and "An impressive house" are CITY with no INDOORS flag, so they were
 * built as streets lined with houses -- a guard house you stand in the
 * middle of a lane to be inside. The name is the building itself: a head
 * noun, at most two words after the article. Over all 45 areas that is those
 * five rooms (two in each Thalos). What it must not take: "Lawn west of
 * house" (Dylan's, outside one), "A collapsed home" (rubble and a crater),
 * and the Smurfs' homes, whose roofs "you rip" off -- a giant standing over
 * a toy village, open air on purpose -- which the apostrophe keeps out.
 */
const NAMED_BUILDING = /^(?:the |an? )?(?:\w+ ){0,2}(?:guard ?house|shack|barracks|hut|hovel|cottage|cabin|house|tavern|inn)\b/i;
/**
 * A room by its own name. The Mud School's "A Room in Mud School", "Furey's
 * Training Room" and "Hatchet's Guild Room" are CITY with no INDOORS flag,
 * and were built as streets, though the first says "Pastels cover these
 * walls" and hangs the school's first sign on one. Over all 45 areas CITY
 * and open to the sky, the word takes those three and nothing else; the
 * rooms of Arachnos that call themselves one are FIELD, and stay as they are.
 */
const NAMED_ROOM = /\broom\b/i;
const roofedByName = (room) => room.sector === SECTOR.CITY && (NAMED_BUILDING.test(room.name) || NAMED_ROOM.test(room.name));
/**
 * One of the Mud School's Arena rooms: "Ceilings can barely be seen in this
 * huge Arena". build.js builds the 25 of them as one hall -- no walls between
 * them, a sand floor, columns and a timbered ceiling over the lot -- and the
 * server holds a step to no wall of theirs (server/world.mjs `walled`). The
 * layout is untouched: they are walled for it as before, so no cell moves.
 */
export const isHallRoom = (room) => room.areaFile === 'school.are' && /\barena\b/i.test(room.name);
export const isOpenAir = (room) => (isOutdoor(room) && !roofedByName(room)) || isCanopy(room)
  || (!!eastStyle(room) && eastStyle(room) !== 'cave') || hoodStyle(room) === 'court';
/**
 * `isOpenAir` for a zone's rooms before that zone is built: what a vista
 * (vista.js) is planned by, and the walls the server holds a step to
 * (server/world.mjs).
 */
export function openAirIn(world) {
  classifyCanopy(world);
  return isOpenAir;
}

// ------------------------------------------- what lies over a way up or down --

/**
 * What shuts a way up or down that has a door in it, by its own words.
 *
 * 71 exits up or down are doors, and their resets shut 57 of them. Over every
 * one build.js stood an open flight, so a body walked through a door a typed
 * `down` was refused at. Their texts say what each one is, and it is seldom a
 * staircase standing in the open: the graveyard's tomb stones are "a large
 * rectangular slab of dark grey stone that has been placed face up in the
 * ground", the vampire's den has "one coffin ... in the center of the room",
 * the forge's smoke "pours into a vent in the ceiling", a store room's dust
 * hides "the outline of a trapdoor".
 *
 * Read from both ends of the way: the two exits' keywords first, because a
 * door's keyword is its name ("tomb stone", "lid coffin", "floorboards
 * boards"); where both are empty, the exits' own descriptions and then the two
 * rooms'. `null` when neither exit is a door. `{ kind: 'none' }` for a door
 * the words make a passage with nothing in it to shut -- "a clawed passage
 * that slopes upward", "a stone staircase leading down", "the steps appear
 * like they will hold your weight" -- which stays the open flight it was, and
 * which the server lets a body take whatever its door says. Otherwise
 * `{ kind, ladder }`:
 *   slab        a stone laid face up in the ground over a tomb
 *   coffin      a coffin's lid, with the coffin standing over the way down
 *   grate       iron bars: a grate, a grating, a vent
 *   boards      floorboards laid over the opening
 *   forcefield  a forcefield
 *   stone       a stone door, rocks, an altar, a secret door
 *   trapdoor    a wooden trapdoor or hatch: what a door in a floor is when
 *               nothing says otherwise
 * `ladder` when the words climb it by one ("a ladder climbs up to a hatchway
 * in the ceiling"), or it is a grate or a vent: the flight under it is drawn
 * as a ladder.
 *
 * Over all 45 areas this reads the 37 ways the 71 doors are on; the words that
 * decide each are in /tmp/dk/wave15/trapdoors.json's quotes.
 */
const LID_WORDS = [
  ['coffin', /\b(coffins?|sarcophag\w*)\b/i],
  ['slab', /\b(tomb ?stones?|grave ?stones?|slabs?)\b/i],
  ['grate', /\b(grates?|gratings?|grilles?|vents?)\b/i],
  ['forcefield', /\bforce ?fields?\b/i],
  ['boards', /\b(floor ?boards?|boards)\b/i],
  ['stone', /\b(stones?|rocks?|altars?|boulders?)\b/i],
  ['trapdoor', /\b(trap ?doors?|hatch\w*)\b/i],
  ['stone', /\bsecret\b/i],
];
/** What a way is when it is not a lid. */
const PASSAGE = /\b(tunnels?|stair ?case|stairs?|stairway|steps|passages?|slopes?)\b/i;
/** A ladder and the lid it climbs to, in one sentence. */
const LADDER = /\bladder\b[^.]*\b(hatch\w*|trap ?doors?|grates?|vents?)\b|\b(hatch\w*|trap ?doors?|grates?|vents?)\b[^.]*\bladder\b/i;

export function wayLid(world, vnum, dir) {
  const room = world.rooms.get(vnum);
  const exit = room && room.exits[dir];
  if (!exit || dir < 4) return null;
  const other = world.rooms.get(exit.to);
  const back = other && other.exits[REVERSE_DIR[dir]];
  const ends = [exit, back && back.to === vnum ? back : null].filter(Boolean);
  if (!ends.some((e) => e.locks & EX_ISDOOR)) return null;
  const keys = ends.map((e) => e.keyword || '').join(' ');
  const said = ends.map((e) => e.description || '').join(' ');
  const rooms = [room, other].filter(Boolean).map((r) => r.description).join(' ');
  const find = (text) => LID_WORDS.find(([, re]) => re.test(text))?.[0] || null;
  let kind = find(keys) || (PASSAGE.test(keys) ? 'none' : null);
  if (!kind && !keys.trim()) kind = find(said) || (PASSAGE.test(said) ? 'none' : null) || find(rooms);
  if (!kind) kind = 'trapdoor';
  if (kind === 'none') return { kind };
  return { kind, ladder: kind === 'grate' || LADDER.test(`${said} ${rooms}`) };
}

/**
 * A way down with no way back up: the mud's one-way traps. "A well leads down
 * into darkness ... impossible to climb back up", "an air shaft leads upwards,
 * but it looks far too slippery to climb", "You have fallen into the bottomless
 * pit." build.js makes it a shaft with nothing in it to climb, and the server
 * lets nobody climb it.
 */
export function isDrop(world, upper, lower) {
  const down = world.rooms.get(upper)?.exits[5];
  const up = world.rooms.get(lower)?.exits[4];
  return !!down && down.to === lower && !(up && up.to === upper);
}

// build.js's grid, repeated as nav.js and game.js repeat it: this file has no three.js to import it from.
const CELL = 13;
const LEVEL_H = 7.6;

/**
 * The shafts of the ways up and down that build.js shuts or leaves empty -- a
 * lid's (`wayLid`, any kind but `none`) and a drop's (`isDrop`) -- from layout
 * links of kind `stairs`, as `{ lower, upper, floor }` (the two rooms' vnums,
 * the height of the floor above) under the key `level,x,z` of the upper room's
 * cell. Whoever counts the room a body is in asks `shaftAt` for it: in a
 * shaft the floor above is where one room ends and the other begins, not half
 * a level, so a body on the flight under a shut lid is still in the room below
 * and one falling down a drop is in it once through the floor.
 *
 * `frame` moves the key out of the layout's own cell, `(upper) => { level, x, z }`
 * for the upper room's cell `{ vnum, level, x, z }`: game.js's counter holds
 * every zone side by side, and two zones' shafts can share one layout cell
 * (the chapel's #3405 and galaxy's #9301 both lie at 0,0 on level 0).
 */
export function shaftsOf(world, links, frame = (upper) => upper) {
  const shafts = new Map();
  for (const link of links) {
    if (link.kind !== 'stairs' || !link.to) continue;
    const up = link.dir === 4;
    const lower = up ? link.from : link.to; const upper = up ? link.to : link.from;
    const lid = wayLid(world, link.from.vnum, link.dir);
    const drop = !lid && isDrop(world, upper.vnum, lower.vnum);
    if (!(lid && lid.kind !== 'none') && !drop) continue;
    const cell = frame(upper);
    shafts.set(`${cell.level},${cell.x},${cell.z}`, { lower: lower.vnum, upper: upper.vnum, floor: upper.level * LEVEL_H });
  }
  return shafts;
}

/**
 * The shaft a point at `feet` is in (`shaftsOf`'s value), or null: in the
 * column of a shaft's cell and more than 0.3 m under the floor above, so that
 * standing on that floor is still the room above. In the frame the shafts were
 * keyed in.
 */
export function shaftAt(shafts, x, feet, z) {
  const shaft = shafts.get(`${Math.round(feet / LEVEL_H)},${Math.round(x / CELL)},${Math.round(z / CELL)}`);
  return shaft && feet < shaft.floor - 0.3 ? shaft : null;
}

/**
 * The flight under a lid, in the frame build.js lays a staircase out in:
 * `along` from the lower room's middle towards the wall the flight starts at,
 * `across` square to that, metres. The open flight is 3.2 m wide and climbs a
 * level in 7.4 m, which wants a 5.3 by 4.0 m hole in the floor above: no
 * trapdoor covers that. This one climbs at 60 degrees, risers of 0.475 m (a
 * step a body takes, player.js STEP_UP 0.62) over treads of 0.275, 1.3 m
 * wide, so a head comes up through 1.7 m of opening at its head and through
 * 2.7 m of the ceiling below. Its top step is one riser under the floor
 * above, the first step down from it: with a tread at the floor's own height
 * in the opening, a body walking in from the flight's head stood on that
 * tread and stepped across to the floor beyond, and never went down.
 */
export const LID_FLIGHT = { start: 4.5, steps: 15, riser: 7.6 / 16, tread: 0.275, width: 1.3 };
LID_FLIGHT.end = LID_FLIGHT.start - LID_FLIGHT.steps * LID_FLIGHT.tread;
LID_FLIGHT.rise = LID_FLIGHT.steps * LID_FLIGHT.riser;
/**
 * The hole a lid lies in, along and across in that frame: a tomb's slab and a
 * coffin are long. 1.46 m across, so that the lining of the frame or kerb it
 * lies in (tools/blender/hatches.py: 0.9 of a kerb's clear opening, 0.95 of a
 * frame's) stands clear of the 1.3 m flight under it. 1.7 m along at least:
 * from the flight's top step the floor at the far edge is out of a body's
 * radius and a step, so walking in it goes down.
 */
export const lidOpening = (kind) => ({ a0: 0.05, a1: kind === 'slab' || kind === 'coffin' ? 2.35 : 1.75, half: 0.73 });
/**
 * The hole a lid's flight comes up through in the ceiling below, along: past
 * its far end a head clears that ceiling, and a body the lid stops (a radius
 * short of the far edge of its opening) stands inside it, not under its slab.
 */
export const lidCeiling = (kind) => ({ a0: 0.05, a1: Math.max(2.75, lidOpening(kind).a1 + 0.8) });
/** The open shaft of a drop: a well in the middle of the floor. */
export const DROP_OPENING = { a0: -1.5, a1: 0.9, half: 1.2 };

/**
 * Midgaard's river runs in a channel under the street. Its own words: "The
 * riverbanks are too steep to climb" (#3201, #3202), and "the river flows
 * west through an opening in the wall ten feet below the bridge" (#3051) --
 * the only banks in the 45 areas the prose calls too steep. Laid on the
 * ground like a pond it read as reeds and a pool in the middle of town, with
 * the bridge a cobbled street 58 m from the water. The river is the water
 * rooms of one area on one level that exits join to a room saying so; their
 * floor lies `RIVER_DROP` under their level's. build.js builds the channel,
 * its quays and the decks over it, and the server's `liftAt` takes the same
 * answer as it takes a temple's mound.
 */
export const RIVER_DROP = 3;
const STEEP_BANKS = /\btoo steep to climb\b/i;
const isWaterRoom = (room) => room.sector === SECTOR.WATER_SWIM || room.sector === SECTOR.WATER_NOSWIM;
export function sunkRivers(world, layout) {
  const sunk = new Set();
  for (const [vnum, cell] of layout.cells) {
    const room = world.rooms.get(vnum);
    if (!room || sunk.has(vnum) || !isWaterRoom(room) || !STEEP_BANKS.test(room.description)) continue;
    const queue = [room];
    while (queue.length) {
      const r = queue.shift();
      const c = layout.cells.get(r.vnum);
      if (!c || sunk.has(r.vnum) || c.level !== cell.level) continue;
      sunk.add(r.vnum);
      for (const e of r.exits.slice(0, 4)) {
        const next = e && world.rooms.get(e.to);
        if (next && isWaterRoom(next) && next.areaFile === room.areaFile && !sunk.has(next.vnum)) queue.push(next);
      }
    }
  }
  return sunk;
}

// ------------------------------------------------------------- winter ----

/**
 * Where it is winter, by area and by the room's own words. Not by words alone:
 * across the 45 stock areas the vocabulary also takes Hood's "Ice Dragon Way"
 * (a street named for a dragon), a cavern's "icy" chill, a Gnome stream that
 * is "frigid" and a High Tower bedroom, and none of those is snowed on. Mahn-
 * Tor says it in its prose -- "the ice and snow covered shops and homes",
 * "the frigid wastelands", "the cold here" -- and the area is the licence to
 * believe it; the forest, hills and marsh below the cliff say none of it, and
 * the cliffside is bare rock in a cloud.
 */
export const FROZEN_AREAS = new Set(['mahntor.are']);
const FROST_WORDS = /\b(snow\w*|ice|icy|frost\w*|frozen|frigid|arctic|glaciers?|blizzards?|cold)\b/i;
export const isFrozen = (room) => FROZEN_AREAS.has(room.areaFile) && isOpenAir(room)
  && FROST_WORDS.test(`${room.name} ${room.description}`);

/**
 * A walled room that opens onto frozen ground: the shop, the tavern and the
 * guard houses of Mahn-Tor, whose outsides stand in the snow. Not the keep,
 * which is carved out of the mountain and has no outer wall to frost.
 */
const frontsFrozen = new WeakSet();
const NOT_A_FRONT = /\b(keep|hall|chambers?|sanctum|study|throne)\b/i;
export function markFrost(world) {
  for (const room of world.rooms.values()) {
    if (!FROZEN_AREAS.has(room.areaFile) || isOpenAir(room) || NOT_A_FRONT.test(room.name)) continue;
    const onto = room.exits.some((exit, dir) => {
      const next = exit && !exit.offMap && dir < 4 && world.rooms.get(exit.to);
      return next && isFrozen(next);
    });
    if (onto) frontsFrozen.add(room);
  }
}
export const frontsFrost = (room) => frontsFrozen.has(room);
