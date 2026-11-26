/**
 * Assertions for the rest of the Merc port (src/rules/*, src/save.js): area
 * resets, conditions, containers and corpses, doors and keys, decay, the
 * spec_funs, the command line, and a save/load round trip -- all over the
 * default six areas, headless, under plain node.
 *
 *     node tools/rules-check.mjs
 *
 * Exits non-zero if any assertion fails.
 */

import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

import { parseArea, buildWorld, SECTOR, ROOM_INDOORS, ITEM, EX_CLOSED, EX_LOCKED } from '../src/are.js';
import { layoutWorld } from '../src/layout.js';
import { createGame, createCharacter, POS, WEAR } from '../src/game.js';
import { createNav } from '../src/nav.js';
import { AFF } from '../src/rules/handler.js';
import { installSave, serialize, restore } from '../src/save.js';
import { EXTRA_SOCIALS } from '../src/rules/socials-extra.js';
import { typedDirection } from '../src/rules/interp.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['midgaard', 'haon', 'shire', 'marsh', 'trollden', 'grave'];
const world = buildWorld(FILES.map((f) => parseArea(readFileSync(join(root, 'merc21/area', `${f}.are`), 'utf8'), `${f}.are`)));
const layout = layoutWorld(world, { startVnum: 3001, maxRooms: 400 });
const CELL = 13;
const LEVEL_H = 7.6;
const OUTDOOR = new Set([SECTOR.CITY, SECTOR.FIELD, SECTOR.FOREST, SECTOR.HILLS, SECTOR.MOUNTAIN,
  SECTOR.WATER_SWIM, SECTOR.WATER_NOSWIM, SECTOR.DESERT, SECTOR.AIR]);
const built = { rooms: new Map(), colliders: [], portals: [] };
for (const [vnum, cell] of layout.cells) {
  const room = world.rooms.get(vnum);
  built.rooms.set(vnum, {
    room, cell, center: { x: cell.x * CELL, y: cell.level * LEVEL_H, z: cell.z * CELL },
    outdoor: OUTDOOR.has(room.sector) && !(room.flags & ROOM_INDOORS), materials: {},
  });
}

const failures = [];
const check = (ok, label, detail) => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${detail !== undefined ? `  (${detail})` : ''}`);
  if (!ok) failures.push(label);
};

/** A fresh game, a transcript of what it said, and a way to stand somewhere. */
function fresh(classIndex = 3, seed = 7) {
  const game = createGame({ world, layout, built, seed, classIndex });
  const said = [];
  game.listen((e) => { if (e.text) said.push(e.text); });
  const eye = { x: 0, y: 0, z: 0 };
  const look = { x: 0, y: 0, z: -1 };
  const stand = (vnum, dx = 0.4, dz = 0.4) => {
    const c = built.rooms.get(vnum).center;
    eye.x = c.x + dx; eye.y = c.y + 1.72; eye.z = c.z + dz;
    game.update(0.02, eye, look);
  };
  const run = (seconds, dt = 0.05) => { for (let t = 0; t < seconds; t += dt) game.update(dt, eye, look); };
  const say = (line) => { said.length = 0; game.interpret(line); return said.join(' | '); };
  const obj = (vnum) => game.MERC.createObject(world.objProtos.get(vnum), 1);
  return { game, said, stand, run, say, obj, eye, look };
}

// ------------------------------------------------------------ interp.c --
console.log('\nTHE COMMAND LINE');
{
  const t = fresh();
  t.stand(3001);
  check(t.say('l').startsWith('The Temple Of Midgaard'), "'l' is look", t.say('l').slice(0, 40));
  check(/You are carrying/.test(t.say('i')), "'i' is inventory");
  check(t.say('xyzzy') === 'Huh?', 'an unknown word is Huh?');
  check(/perfect match|Death will thank/.test(t.say('con executioner')), 'consider reads the level gap');
  check(/You smile/.test(t.say('smile')), 'the socials are there', `${t.say('socials').split('|').length} lines of them`);
  t.game.state.position = POS.SLEEPING;
  check(t.say('look') === 'In your dreams, or what?', 'position gates a command the way interp.c does');
  check(t.say('score').startsWith('You are'), '...and lets through one that needs no position');
  t.game.state.position = POS.STANDING;
  // #3200's west leads to room -1: a view, not a way (db.c fix_exits).
  t.game.state.roomVnum = 3200;
  check(t.say('exits') === 'Obvious exits: | East  - On the River', 'exits leaves out an exit to room -1', t.say('exits'));
  check(t.say('exits auto') === '[Exits: east]', '...and so does the room line', t.say('exits auto'));
  check(t.say('look west') === 'You see the river flowing west into the Forest of Haon-Dor.', 'look <dir> still reads its words', t.say('look west'));
}
// On a server a page walks a typed direction itself (link.js); the server has
// no body to walk and answers "Alas", so every spelling Merc reads as one must
// be caught here. A phone capitalises the first letter of a line.
{
  const read = (line) => typedDirection(line);
  const ways = ['down', 'Down', 'D', 'DOWN', ' d ', 'East', 'n', 'We', 'U'].map(read);
  check(ways.join() === '5,5,5,5,5,1,0,3,4', 'a typed direction is read in any case, by the prefix rule', ways.join());
  const others = ['say down', 'wear', 'Wear', 'look', '', 'd2'].map(read);
  check(others.every((d) => d === -1), '...and a line that is no direction is not one', others.join());
}

// ------------------------------------------------- a storey up or down --
console.log('\nWHO IS HERE, A STOREY UP OR DOWN');
{
  // Mud School's dungeon lies under its arena: from #3734 a bear in #3748,
  // 7.6 m below, was "here" by the 9 m rule, and `kill bear` began a fight in
  // which neither could reach the other. One mobile of a name no other has,
  // out of its room and 6 m off yours: below the floor, then on it.
  const t = fresh();
  t.stand(3001);
  const counts = new Map();
  for (const s of t.game.mobs) for (const kw of s.proto.keywords.split(' ')) counts.set(kw, (counts.get(kw) || 0) + 1);
  const slot = t.game.mobs.find((s) => !s.dead && s.roomVnum !== 3001 && counts.get(s.proto.keywords.split(' ')[0]) === 1);
  const name = slot.proto.keywords.split(' ')[0];
  const c = built.rooms.get(3001).center;
  slot.pos = { x: c.x + 6, y: c.y - LEVEL_H, z: c.z };
  check(t.say(`consider ${name}`) === "They're not here.", 'a mobile a storey below, out of the room, is not here', `${name} in #${slot.roomVnum}: ${t.say(`consider ${name}`)}`);
  check(t.say(`kill ${name}`) === "They aren't here.", '...and kill does not begin a fight with it', t.say(`kill ${name}`));
  check(!t.game.state.fighting, '...nor is anyone fighting');
  slot.pos = { x: c.x + 6, y: c.y + LEVEL_H, z: c.z };
  check(t.say(`consider ${name}`) === "They're not here.", 'a storey above is not here either', t.say(`consider ${name}`));
  slot.pos = { x: c.x + 6, y: c.y, z: c.z };
  check(t.say(`consider ${name}`) !== "They're not here.", 'on your own floor, 6 m off, out of the room, it still is', t.say(`consider ${name}`));
}

// ---------------------------------------------------------- socials -----
console.log('\nA SOCIAL OF OUR OWN');
{
  // A server's game with three players in the Temple, and what each of them
  // is sent: a line is for one player (`pc`) or for the room but for some
  // (`room`, `except`), as act()'s TO_CHAR, TO_VICT and TO_NOTVICT are.
  const game = createGame({ world, layout, built, seed: 7, server: {} });
  const players = [['Arwen', 2], ['Boromir', 1], ['Celeborn', 1]].map(([name, sex], i) => {
    const ch = createCharacter(3, { sex });
    ch.name = name; ch.displayName = name;
    const pc = game.addPlayer(ch, { id: i + 1 });
    game.placePlayer(pc, 3001, { quiet: true });
    return pc;
  });
  const heard = new Map(players.map((pc) => [pc.id, []]));
  game.listen((e) => {
    if (!e.text) return;
    for (const pc of players) {
      const mine = e.pc !== undefined ? e.pc === pc.id : e.room === pc.ch.roomVnum && !(e.except || []).includes(pc.id);
      if (mine) heard.get(pc.id).push(e.text);
    }
  });
  /** What `line` typed by `who` sent to each player, by name. */
  const typed = (who, line) => {
    for (const lines of heard.values()) lines.length = 0;
    game.withPlayer(players[who], () => game.interpret(line));
    return Object.fromEntries(players.map((pc) => [pc.ch.name, heard.get(pc.id).join(' | ')]));
  };
  const same = (got, want) => JSON.stringify(got) === JSON.stringify(want);

  let r = typed(0, 'rofl');
  check(same(r, { Arwen: 'You roll on the floor laughing.', Boromir: 'Arwen rolls on the floor laughing.', Celeborn: 'Arwen rolls on the floor laughing.' }),
    'rofl: the player and the room each get their line', JSON.stringify(r));
  r = typed(0, 'rofl boromir');
  check(same(r, { Arwen: 'You roll on the floor laughing at Boromir.', Boromir: 'Arwen rolls on the floor laughing at you.', Celeborn: 'Arwen rolls on the floor laughing at Boromir.' }),
    'rofl at a player: the player, the one laughed at and the rest of the room each get theirs', JSON.stringify(r));
  r = typed(0, 'rofl self');
  check(same(r, { Arwen: 'You roll on the floor laughing at yourself.', Boromir: 'Arwen rolls on the floor laughing at herself.', Celeborn: 'Arwen rolls on the floor laughing at herself.' }),
    'rofl at yourself: the player and the room each get theirs', JSON.stringify(r));
  r = typed(1, 'rof arwen');
  check(r.Arwen === 'Boromir rolls on the floor laughing at you.', 'an abbreviation finds it', r.Arwen);
  const t = fresh();
  t.stand(3001);
  check(t.say('rofl') === 'You roll on the floor laughing.', 'and in the page, alone: the player gets the first line', t.say('rofl'));

  check(EXTRA_SOCIALS.every((row) => row.length === 8 && row.every((x, i) => (i === 0 ? /^[a-z]+$/.test(x) : x === null || typeof x === 'string'))),
    "every row has Merc's shape: a name and seven texts");
  // A row of ours named like one of Merc's loses to it, in the table and in the list.
  EXTRA_SOCIALS.push(['smile', 'NOT MERC', null, null, null, null, null, null]);
  try {
    check(/You smile/.test(t.say('smile')) && !/NOT MERC/.test(t.say('smile')), "on a clash of names Merc's row wins", t.say('smile'));
    const listed = t.say('socials').split(/[ |]+/).filter((w) => w === 'smile' || w === 'rofl');
    check(listed.join(' ') === 'smile rofl', 'and the list names each social once, ours after Merc\'s', listed.join(' '));
  } finally { EXTRA_SOCIALS.pop(); }
}

// ----------------------------------------------------------- aliases -----
console.log('\nALIASES');
{
  const t = fresh();
  t.stand(3001);
  /** What a command printed, line by line. */
  const lines = (line) => { t.say(line); return t.said.slice(); };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  check(t.say('alias') === 'You have no aliases defined.', 'a new character has no aliases', t.say('alias'));
  check(t.say('alias lx look;exits') === "lx is now aliased to 'look;exits'.", 'alias <word> <commands> defines one', t.say('alias lx look;exits'));
  check(same(lines('lx'), [...lines('look'), ...lines('exits')]) && lines('lx').length > 2, 'the alias runs each of its commands, as typed one after another');
  t.say('alias cx consider');
  check(same(lines('cx executioner'), lines('consider executioner')) && lines('cx executioner').length === 1, 'what is typed after the alias goes on the end of its last command');
  check(same(lines('alias'), ['Your aliases:', `${'cx'.padEnd(12)} consider`, `${'lx'.padEnd(12)} look;exits`]), 'alias alone lists them', lines('alias').join(' | '));
  check(t.say('alias lx') === "lx is aliased to 'look;exits'." && t.say('alias nope') === 'That alias is not defined.', 'alias <word> shows one', t.say('alias lx'));
  t.say('alias lx look');
  check(same(lines('lx'), lines('look')), 'defining it again replaces it');
  check(t.say('unalias lx') === "The alias 'lx' is gone." && t.say('lx') === 'Huh?', 'unalias <word> removes it, and the word means nothing again', t.say('lx'));
  check(t.say('unalias lx') === 'That alias is not defined.' && t.say('unalias') === 'Unalias which alias?', '...and says so when there is none, or no word');

  // An alias may use another; none may come round to itself, however far round.
  t.say('alias n1 look');
  t.say('alias n2 n1;exits');
  check(same(lines('n2'), [...lines('look'), ...lines('exits')]), 'an alias may use another alias');
  t.say('alias zz zz');
  check(t.say('zz') === 'Alias loop: zz -> zz.', 'an alias that calls itself is stopped, and says so', t.say('zz'));
  t.say('alias a1 look;a2');
  t.say('alias a2 a3');
  t.say('alias a3 a1');
  check(t.say('a1') === 'Alias loop: a1 -> a2 -> a3 -> a1.', '...as is a ring of three, before any of it runs', t.say('a1'));
  t.say('alias b1 look;look;look;look;look');
  t.say('alias b2 b1;b1;b1;b1;b1');
  check(t.say('b2') === 'That runs more than 20 commands; none was run.', 'an alias that fans out past 20 commands runs none', t.say('b2'));
  check(t.say('alias alias look') === 'Sorry, that word is reserved.' && t.say('alias unalias look') === 'Sorry, that word is reserved.', 'alias and unalias cannot themselves be aliased');
  check(/one word/.test(t.say('alias "two words" look')) && /one word/.test(t.say("alias n'o look")), 'the word is one word, of letters and digits', t.say('alias "two words" look'));
  check(t.say('alias x1') === 'That alias is not defined.' && t.say('alias x1 ;') === 'An alias needs a command to run.', 'a word alone shows the alias, and commands that are nothing define none');
  for (const name of ['cx', 'n1', 'n2', 'zz', 'a1', 'a2', 'a3', 'b1', 'b2']) t.say(`unalias ${name}`);
  check(t.say('alias') === 'You have no aliases defined.', 'with the last gone the list is empty again', t.say('alias'));
  for (let i = 1; i <= 32; i++) t.say(`alias q${i} look`);
  check(/at most 32/.test(t.say('alias q33 look')), 'a character may have 32', t.say('alias q33 look'));
  check(t.say('alias q1 exits') === "q1 is now aliased to 'exits'.", '...of which any can still be changed');
}

// ------------------------------------------------------------- scan ------
console.log('\nSCAN');
{
  const t = fresh();
  t.stand(3005);                                  // the Temple Square
  // One mobile of each of the first dozen kinds, and then nobody anywhere: the
  // rest are sent to a room that is on no line from here, so each case puts
  // exactly the ones it means. Nothing runs between that and the commands.
  const kinds = [];
  for (const slot of t.game.mobs) if (!kinds.some((k) => k.proto.vnum === slot.proto.vnum)) kinds.push(slot);
  const spare = kinds.slice(0, 12);
  for (const slot of t.game.mobs) slot.roomVnum = 0;
  const put = (i, vnum) => { spare[i].roomVnum = vnum; return spare[i].proto.short; };
  const names = (list) => list.join(' | ');

  const north1 = put(0, 3001), north2 = put(1, 3054);   // north: the Temple, the Altar behind it
  const east1 = put(2, 3006);                           // east: the Inn's entrance
  const south1 = put(3, 3014), south2 = put(4, 3025);   // south: Market Square, the Common Square
  put(5, 3030);                                         // three rooms south: out of reach
  put(6, 3013);                                         // Market Square's west: not in a line from here
  put(7, 3005);                                         // here: not scan's business
  let got = t.say('scan');
  check(got === names([`North (1): ${north1}`, `North (2): ${north2}`, `East (1): ${east1}`, `South (1): ${south1}`, `South (2): ${south2}`]),
    'scan lists who is one and two rooms away, under the direction and the distance', got);
  put(0, 0); put(1, 0); put(2, 0); put(3, 0); put(4, 0);
  check(t.say('scan') === 'You see no one nearby.', 'and with no one in reach says so');
  const south1b = put(3, 3014);
  const unseen = spare[8].proto.short;
  put(8, 3014); put(9, 3014);
  t.say('scan');                                  // a mobile is made when first looked at
  spare[8].instance.affectedBy |= AFF.INVISIBLE;
  spare[9].instance.affectedBy |= AFF.HIDE;
  check(t.say('scan') === `South (1): ${south1b}`, 'an invisible and a hidden mobile are not seen', t.say('scan'));
  t.game.state.affectedBy |= AFF.DETECT_INVIS;
  check(t.say('scan').includes(unseen), '...until you can detect invisible', t.say('scan'));
  t.game.state.affectedBy &= ~AFF.DETECT_INVIS;
  t.game.state.affectedBy |= AFF.BLIND;
  check(t.say('scan') === "You can't see a thing!", 'a blind player sees nothing, and is told', t.say('scan'));
  t.game.state.affectedBy &= ~AFF.BLIND;
  t.game.state.position = POS.SLEEPING;
  check(t.say('scan') === 'In your dreams, or what?', 'and a sleeper is refused by the position gate, as look is');
  t.game.state.position = POS.STANDING;
  check(t.say('sca') === t.say('scan') && /^Score|^You are/.test(t.say('sc')), "'sca' is scan and 'sc' is still score", t.say('sc').slice(0, 30));

  // A closed door hides the room behind it; opening it shows it.
  const jail = fresh();
  jail.stand(3142);                               // the captain's office, the jail's door to the south
  for (const slot of jail.game.mobs) slot.roomVnum = 0;
  const prisoner = jail.game.mobs[0];
  prisoner.roomVnum = 3143;
  check(jail.say('scan') === 'You see no one nearby.', 'a closed door hides what is behind it', jail.say('scan'));
  jail.game.state.inventory.push(jail.obj(3137));
  jail.say('unlock s'); jail.say('open s');
  check(jail.say('scan') === `South (1): ${prisoner.proto.short}`, '...and an open one does not', jail.say('scan'));
  jail.say('close s');
  check(jail.say('scan') === 'You see no one nearby.', '...and shutting it hides them again');

  // The second room's door is checked too: 3126 south to 3129, whose way south (3600) is a closed grate.
  const grate = fresh();
  grate.stand(3126);
  for (const slot of grate.game.mobs) slot.roomVnum = 0;
  const near = grate.game.mobs[0], far = grate.game.mobs[1];
  near.roomVnum = 3129; far.roomVnum = 3600;
  const lid = world.rooms.get(3129).exits[2];
  check(!!(lid.locks & EX_CLOSED) && lid.to === 3600, 'the grate under #3129 is shut');
  check(grate.say('scan') === `South (1): ${near.proto.short}`, 'a closed door in the second step hides the room beyond it', grate.say('scan'));
  lid.locks &= ~EX_CLOSED;
  check(grate.say('scan') === `South (1): ${near.proto.short} | South (2): ${far.proto.short}`, '...and not when it is open', grate.say('scan'));
  lid.locks |= EX_CLOSED;

  // On a server, the other players are in it too: Boromir a room south, Celeborn two.
  const multi = createGame({ world, layout, built, seed: 7, server: {} });
  for (const slot of multi.mobs) slot.roomVnum = 0;
  const [arwen, boromir, celeborn] = [['Arwen', 3005], ['Boromir', 3014], ['Celeborn', 3025]].map(([name, vnum], i) => {
    const ch = createCharacter(3);
    ch.name = name; ch.displayName = name;
    const pc = multi.addPlayer(ch, { id: i + 1 });
    multi.placePlayer(pc, vnum, { quiet: true });
    return pc;
  });
  const lines = [];
  multi.listen((e) => { if (e.text && e.pc === arwen.id) lines.push(e.text); });
  const scanned = () => { lines.length = 0; multi.withPlayer(arwen, () => multi.interpret('scan')); return lines.join(' | '); };
  check(scanned() === 'South (1): Boromir | South (2): Celeborn', 'another player is listed as a mobile is', scanned());
  boromir.ch.affectedBy |= AFF.INVISIBLE;
  check(scanned() === 'South (2): Celeborn', '...unless you cannot see them', scanned());
}

// ------------------------------------------------------------ db.c ------
console.log('\nAREAS, IN TWO COLUMNS');
{
  // do_areas: iAreaHalf = (top_area + 1) / 2, the first half down the left and
  // the rest down the right, each name `%-39s`; with an odd count the last
  // right-hand cell is NULL and prints as "".
  const columns = (names) => {
    const half = Math.ceil(names.length / 2);
    return Array.from({ length: half }, (_, i) => `${names[i].padEnd(39)}${(names[i + half] || '').padEnd(39)}`);
  };
  for (const drop of [0, 1]) {
    const t = fresh();
    t.stand(3001);
    for (let i = 0; i < drop; i++) t.game.areas.pop();
    const names = t.game.areas.map((a) => a.name);
    t.say('areas');
    const want = columns(names);
    check(t.said.length === Math.ceil(names.length / 2), `areas sends ceil(n / 2) lines, for n = ${names.length}`, `${t.said.length} lines`);
    check(JSON.stringify(t.said) === JSON.stringify(want), '...each two names padded to 39, the first half on the left',
      t.said.find((line, i) => line !== want[i]) ?? 'all match');
  }
}

// ------------------------------------------------------------ doors ------
console.log('\nDOORS AND KEYS');
{
  const t = fresh();
  t.stand(3142);   // the captain's office: its south door is the jail, key 3137
  const exit = world.rooms.get(3142).exits[2];
  const back = world.rooms.get(3143).exits[0];
  check((exit.locks & EX_LOCKED) && (exit.locks & EX_CLOSED), 'the jail door is shut and locked by its D reset');
  check(t.say('open s') === "It's locked.", 'open a locked door: "It\'s locked."');
  check(t.say('unlock door') === 'You lack the key.', 'unlock without the key: "You lack the key."');
  t.game.state.inventory.push(t.obj(3137));
  check(/lack the key/.test(t.say('unlock door')), "'door' finds the first door, east, as find_door does -- its key is 3120");
  check(/Click/.test(t.say('unlock s')), 'unlock with the key carried: *Click*');
  check(!(exit.locks & EX_LOCKED) && !(back.locks & EX_LOCKED), 'unlocking unlocks both sides');
  t.say('open s');
  check(!(exit.locks & EX_CLOSED) && !(back.locks & EX_CLOSED), 'opening opens both sides');
  t.say('close s');
  t.say('lock s');
  check((exit.locks & EX_LOCKED) && (back.locks & EX_LOCKED), 'lock with the key locks it again');
  t.game.state.inventory.length = 0;
  const r = t.game.useDoor(3142, 2);
  check(!r.ok && /locked/.test(r.text), 'E on a locked door without its key refuses and says why', r.text);
  t.game.state.inventory.push(t.obj(3137));
  const r2 = t.game.useDoor(3142, 2);
  check(r2.ok && !(exit.locks & EX_CLOSED), 'E on it with the key unlocks and opens', r2.text);

  // pick lock: a thief with the skill, no key -- and the captain in the room.
  const thief = fresh(2);
  thief.stand(3142);
  thief.game.state.level = 30;
  thief.game.state.learned.pickLock = 100;
  thief.game.forceLocks();
  check(!(world.rooms.get(3142).exits[1].locks & EX_LOCKED), 'G forces every lock');
}

// ------------------------------------------------------ containers --------
console.log('\nCONTAINERS AND CORPSES');
{
  const t = fresh();
  t.stand(3142);
  const desk = t.game.ground.find((o) => o.vnum === 3130);
  check(!!desk && desk.contains.length === 1, 'the captain\'s desk is laid out with a key in it',
    desk ? desk.contains.map((o) => o.name).join(', ') : 'no desk');
  t.eye.x = desk.at.x + 1.2; t.eye.z = desk.at.z; t.game.update(0.02, t.eye, t.look);
  check(t.say('get key desk') === 'The desk is closed.', 'a closed container keeps its contents');
  t.game.state.inventory.push(t.obj(3122));
  t.say('unlock desk');
  t.say('open desk');
  t.say('get key desk');
  check(t.game.state.inventory.some((o) => o.vnum === 3123), 'unlock, open, get key desk', t.said.join(' | '));
  const bag = t.obj(3032);
  t.game.state.inventory.push(bag, t.obj(3009));
  t.say('put pie bag');
  check(bag.contains.length === 1, 'put pie bag', t.said.join(' | '));
  t.say('get pie bag');
  check(bag.contains.length === 0 && t.game.state.inventory.some((o) => o.vnum === 3009), 'get pie bag');
}

// --------------------------------------------------------- conditions ----
console.log('\nHUNGER, THIRST, REGENERATION');
{
  const t = fresh();
  t.stand(3001);
  const s = t.game.state;
  check(s.condition[1] === 48 && s.condition[2] === 48, 'a new character is fed and watered');
  s.condition[1] = 1;
  s.condition[2] = 1;
  s.hit = 1;
  t.run(31);
  check(t.said.includes('You are hungry.') && t.said.includes('You are thirsty.'), 'a tick at 1 says hungry and thirsty');
  const fed = t.game.MERC.hitGain;
  s.hit = 1;
  const starving = fed(s);
  s.condition[1] = 20; s.condition[2] = 20;
  check(fed(s) >= starving * 3, 'hunger and thirst each halve hit_gain', `${starving} starving vs ${fed(s)} fed`);
  s.condition[1] = 0;
  t.game.state.inventory.push(t.obj(3009));
  check(/no longer hungry/.test(t.say('eat pie')), 'eat pie: "You are no longer hungry."', t.said.join(' | '));
  t.stand(3005);
  s.condition[2] = 0;
  const fountain = t.game.ground.find((o) => o.itemType === ITEM.FOUNTAIN && o.inRoom === 3005);
  t.eye.x = fountain.at.x + 1.5; t.eye.z = fountain.at.z; t.game.update(0.02, t.eye, t.look);
  check(/not thirsty/.test(t.say('drink')), 'drink at the Temple Square fountain', t.said.join(' | '));
  check(s.condition[2] === 48, 'the fountain fills you to 48');
  const skin = t.obj(3138);
  skin.values[1] = 0;
  t.game.state.inventory.push(skin);
  t.say('fill skin');
  check(skin.values[1] === skin.values[0], 'fill a water skin at the fountain', t.said.join(' | '));
  s.condition[0] = 12;
  check(/Hic/.test(t.say('drink skin')), 'too drunk to drink: *Hic*');
  const torch = t.obj(3030);
  torch.values[2] = 1;
  t.game.state.inventory.push(torch);
  t.say('hold torch');
  t.run(31);
  check(!t.game.state.equipment[WEAR.LIGHT] && t.said.some((l) => /goes out/.test(l)), 'a torch burns down and goes out');
}

// ------------------------------------------------------ death and decay --
console.log('\nCORPSES, DECAY, AND RESETS');
{
  const t = fresh(3, 11);
  const prey = t.game.mobs.find((s) => s.proto.vnum === 3066);   // an alley cat
  const home = prey.originRoom;
  t.stand(home);
  const mob = t.game.MERC.createMobile(prey.proto, 1, new t.game.MERC.Rng(1));
  void mob;
  const cat = t.game.mobs.find((s) => s === prey);
  t.eye.x = cat.pos.x + 1.4; t.eye.z = cat.pos.z; t.game.update(0.02, t.eye, t.look);
  t.game.state.level = 20;
  t.game.state.hitroll = 30;
  t.game.state.damroll = 40;
  t.game.attackSlot(cat);
  t.run(20);
  check(cat.dead, 'kill an alley cat');
  const corpse = t.game.ground.find((o) => o.itemType === ITEM.CORPSE_NPC);
  check(!!corpse && corpse.name === 'corpse of an alley cat', 'make_corpse: "corpse of an alley cat"', corpse && corpse.name);
  corpse.contains.push(t.obj(3009));
  const area = t.game.areas.find((a) => a.name === world.rooms.get(home).area);
  t.game.resetArea(area.name);
  check(cat.dead, 'the line does not refill while its body is still lying there');
  for (let i = 0; i < 5; i++) t.game.MERC && t.run(30.2);
  check(!t.game.ground.includes(corpse), 'the corpse decays into dust within four ticks',
    t.said.filter((l) => /dust/.test(l)).join(' | '));
  // ...unless the vagabond who scavenges the Dark Alley has had it since.
  const pie = t.game.ground.find((o) => o.vnum === 3009 && o.inRoom !== null)
    || t.game.mobs.find((m) => m.instance && m.instance.inventory.some((o) => o.vnum === 3009));
  check(!!pie, 'and what was in it is left on the floor', pie && pie.inRoom ? 'on the floor' : 'scavenged');
  t.game.resetArea(area.name);
  check(!cat.dead && !!cat.instance, 'area reset brings the alley cat back');
  check(!!cat.task && cat.task.kind === 'arrive', 'and it walks in from a way into the room');
  // Objects: take the mushroom in #6006 and the reset puts another there.
  const t2 = fresh();
  t2.stand(3001);
  const shroom = () => t2.game.ground.filter((o) => o.vnum === 6011 && o.inRoom === 6006);
  check(shroom().length === 1, 'the reset laid a mushroom in #6006');
  t2.game.objFromRoom ? null : null;
  const taken = shroom()[0];
  t2.game.ground.splice(t2.game.ground.indexOf(taken), 1);
  taken.inRoom = null;
  const haon = world.rooms.get(6006).area;
  t2.game.resetArea(haon);
  check(shroom().length === 1, 'an empty area resets its objects', `${shroom().length}`);
  const doorExit = world.rooms.get(6009).exits[0];
  doorExit.locks &= ~EX_CLOSED;
  t2.game.resetArea(haon);
  check(!!(doorExit.locks & EX_CLOSED), 'and shuts its doors to their D state');
}

// --------------------------------------------------------- spec_funs ----
console.log('\nSPEC_FUNS');
{
  const t = fresh();
  const spec = t.game.specFuns;
  check(['spec_guard', 'spec_janitor', 'spec_fido', 'spec_thief', 'spec_executioner', 'spec_mayor']
    .every((n) => typeof spec[n] === 'function'), 'the six non-magic spec_funs are registered');
  // The mayor: set the mud clock to eight in the evening and let him walk.
  const mayor = t.game.mobs.find((s) => s.record.special === 'spec_mayor');
  t.stand(3014);
  t.game.setMudHour(20);
  const gateE = world.rooms.get(3041).exits[1];
  let saidClosed = false;
  for (let i = 0; i < 20 * 60 * 4 && !(gateE.locks & EX_LOCKED); i++) {
    t.game.update(0.25, t.eye, t.look);
    if (t.game.weather().hour !== 20) t.game.setMudHour(20);
    saidClosed = saidClosed || t.said.some((l) => /closed!/.test(l));
  }
  check(!!(gateE.locks & EX_CLOSED) && !!(gateE.locks & EX_LOCKED), 'the mayor closes and locks the east gate at 20:00',
    `at #${mayor.roomVnum}, path at ${t.game.mayorState().pos}`);
  // The janitor: drop a bottle in his room and wait.
  const janitor = t.game.mobs.find((s) => s.record.special === 'spec_janitor');
  // Not while he is on his way out of the room: a wander already under way
  // carries him off before his spec_fun next looks at the floor.
  for (let i = 0; i < 600 && janitor.travel; i++) t.game.update(0.1, t.eye, t.look);
  t.stand(janitor.roomVnum);
  const bottle = t.obj(3001);
  // A free spot a few metres off in the room he is in now: two metres east
  // of him could be over a stairwell, and the bottle fell into the room below.
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const at = createNav({ layout, built, world }).randomSpot(janitor.roomVnum, rand, { near: janitor.pos, radius: 4 });
  if (!at) throw new Error(`rules-check: no free spot near the janitor in #${janitor.roomVnum}`);
  t.game.ground.push(Object.assign(bottle, { inRoom: janitor.roomVnum, at }));
  for (let i = 0; i < 400 && bottle.inRoom !== null; i++) t.game.update(0.1, t.eye, t.look);
  check(bottle.inRoom === null && janitor.instance.inventory.includes(bottle), 'the janitor walks over and picks up a bottle');
}

// A fido and a corpse: it crosses the room and eats it, leaving the gear.
{
  const t = fresh(3, 31);
  const fido = t.game.mobs.find((s) => s.record.special === 'spec_fido');
  t.stand(fido.roomVnum);
  const corpse = t.game.MERC.createObject(world.objProtos.get(3009), 1);
  Object.assign(corpse, { itemType: ITEM.CORPSE_NPC, name: 'corpse of a rat', keywords: 'corpse', contains: [t.obj(3020)], inRoom: fido.roomVnum, at: { ...fido.pos, x: fido.pos.x + 2 } });
  t.game.ground.push(corpse);
  for (let i = 0; i < 600 && corpse.inRoom !== null; i++) t.game.update(0.1, t.eye, t.look);
  check(corpse.inRoom === null && t.game.ground.some((o) => o.vnum === 3020), 'fido walks to a corpse, devours it and leaves the dagger',
    t.said.filter((l) => /devours/.test(l)).join(' | '));
}
// spec_guard: a mobile fighting you, more evil than you, is set upon.
{
  const t = fresh(3, 41);
  const guard = t.game.mobs.find((s) => s.record.special === 'spec_guard' && s.roomVnum === 3014);
  t.stand(3014);
  t.game.grace(1e9);
  const evil = t.game.mobs.find((s) => s !== guard && s.roomVnum === 3014 && !s.record.special)
    || t.game.mobs.find((s) => s.proto.vnum === 3065);
  const mob = t.game.MERC && evil ? (evil.instance || null) : null;
  void mob;
  const beggar = t.game.mobs.find((s) => s.proto.vnum === 3065);
  // Walk a beggar into the square and have it pick a fight with you.
  beggar.roomVnum = 3014; beggar.pos = { ...guard.pos, x: guard.pos.x + 1.5 }; beggar.anchor = { ...beggar.pos };
  t.eye.x = beggar.pos.x + 1.2; t.eye.z = beggar.pos.z; t.game.update(0.02, t.eye, t.look);
  t.game.attackSlot(beggar);
  beggar.instance.alignment = -800;
  // Enough HP to survive the guard's opening blow: stopFighting(beggar, true) now clears the guard too when it kills.
  beggar.instance.hit = beggar.instance.maxHit = 200;
  let target = null;
  for (let i = 0; i < 200 && !target; i++) {
    t.game.update(0.1, t.eye, t.look);
    if (guard.instance && guard.instance.fighting) target = guard.instance.fighting;
  }
  check(!!target && target.slot === beggar, 'spec_guard sets upon the evil one fighting you',
    `${t.said.filter((l) => /PROTECT/.test(l)).join(' | ')} -> ${target ? target.name : 'nobody'}`);
}
// spec_thief: stand by a thief with a purse and it sidles up and dips.
{
  const t = fresh(3, 51);
  const thief = t.game.mobs.find((s) => s.record.special === 'spec_thief' && s.proto.vnum === 3005);
  t.stand(thief.roomVnum);
  t.eye.x = thief.pos.x + 4; t.eye.z = thief.pos.z; t.game.update(0.02, t.eye, t.look);
  t.game.state.gold = 1000;
  let caught = false;
  for (let i = 0; i < 1200 && t.game.state.gold === 1000 && !caught; i++) {
    t.game.update(0.1, t.eye, t.look);
    caught = t.said.some((l) => /hands in your wallet/.test(l));
  }
  check(t.game.state.gold < 1000 || caught, 'spec_thief comes up and steals gold (or is caught at it)',
    caught ? 'caught' : `${1000 - t.game.state.gold} gold gone`);
}
// Training at the sailor.
{
  const t = fresh(3, 61);
  const sailor = t.game.mobs.find((s) => s.proto.vnum === 3007);
  t.stand(sailor.roomVnum);
  t.eye.x = sailor.pos.x + 1.5; t.eye.z = sailor.pos.z; t.game.update(0.02, t.eye, t.look);
  const before = t.game.state.permStr;
  t.say('train str');
  check(t.game.state.permStr === before + 1 && t.game.state.practice === 18, 'train str at the sailor: +1 for 3 practices (a warrior\'s prime)',
    t.said.join(' | '));
}
// Practising a spell at a guildmaster: skill_lookup finds spells as well as
// skills, by the prefix of the name, and a class still cannot practise what
// it does not reach.
{
  const at = (classIndex) => {
    const t = fresh(classIndex, 63);
    const master = t.game.mobs.find((s) => s.proto.vnum === 3020);
    t.stand(master.roomVnum);
    t.eye.x = master.pos.x + 1.5; t.eye.z = master.pos.z; t.game.update(0.02, t.eye, t.look);
    t.game.state.level = 3; t.game.state.practice = 4;
    return t;
  };
  const mage = at(0);
  const before = mage.game.state.learned['magic missile'];
  const full = mage.say('practice magic missile');
  const short = mage.say('practice magic');
  check(/You (practice|are now an adept of) magic missile/.test(full) && /magic missile/.test(short) && !/can't/.test(short)
    && mage.game.state.practice === 2 && mage.game.state.learned['magic missile'] > before,
  'a level-3 mage practises magic missile at the guildmaster, by its name and by a prefix',
  `${full} | ${short} | ${before}% -> ${mage.game.state.learned['magic missile']}%, ${mage.game.state.practice} left`);
  const warrior = at(3);
  check(warrior.say('practice magic missile') === "You can't practice that." && /You practice kick|adept of kick/.test(warrior.say('practice kick')),
    'a warrior cannot practise magic missile, and still practises kick', warrior.said.join(' | '));
}
// do_practice and do_train look in your room, as find_keeper does: the
// terminal's walker ends a step anywhere in a room, and from its far corner
// the guildmaster and the sailor were out of reach.
{
  /** The corner of the master's room farthest from him that still counts as his room, and how far that is. */
  const farCorner = (t, master) => {
    let best = null;
    for (const [dx, dz] of [[-5.5, -5.5], [-5.5, 5.5], [5.5, -5.5], [5.5, 5.5]]) {
      t.stand(master.roomVnum, dx, dz);
      if (t.game.state.roomVnum !== master.roomVnum) continue;
      const d = Math.hypot(t.eye.x - master.pos.x, t.eye.y - master.pos.y, t.eye.z - master.pos.z);
      if (!best || d > best.d) best = { d, dx, dz };
    }
    t.stand(master.roomVnum, best.dx, best.dz);
    return best.d;
  };
  const mage = fresh(0, 63);
  mage.game.state.level = 3; mage.game.state.practice = 4;
  const master = mage.game.mobs.find((s) => s.proto.vnum === 3020);
  const away = farCorner(mage, master);
  const practised = mage.say('practice magic missile');
  check(mage.game.state.roomVnum === master.roomVnum && away > 6 && /You (practice|are now an adept of) magic missile/.test(practised),
    'from the far corner of the guild, over 6 m from the guildmaster, practice still works',
    `#${mage.game.state.roomVnum}, ${away.toFixed(1)} m: ${practised}`);
  mage.stand(3013);
  check(mage.game.state.roomVnum === 3013 && mage.say('practice magic missile') === "You can't do that here.",
    'out on the street, practice finds no guildmaster', `#${mage.game.state.roomVnum}`);

  const t = fresh(3, 61);
  const sailor = t.game.mobs.find((s) => s.proto.vnum === 3007);
  const far = farCorner(t, sailor);
  const before = t.game.state.permStr;
  const trained = t.say('train str');
  check(t.game.state.roomVnum === sailor.roomVnum && far > 9 && t.game.state.permStr === before + 1,
    'from the far corner of his room, over 9 m from the sailor, train still works',
    `#${t.game.state.roomVnum}, ${far.toFixed(1)} m: ${trained}`);
  t.stand(3013);
  check(t.game.state.roomVnum === 3013 && t.say('train str') === "You can't do that here.",
    'out on the street, train finds no trainer', `#${t.game.state.roomVnum}`);
}
// Hiding: an aggressive mobile cannot see you -- a grey wolf in Haon Dor,
// which jumps anyone it can see (it is not ACT_WIMPY).
{
  const wolf = (t) => t.game.mobs.find((m) => m.proto.vnum === 6102);
  const seen = fresh(2, 71);
  const w0 = wolf(seen);
  seen.stand(w0.roomVnum);
  seen.eye.x = w0.pos.x + 2; seen.eye.z = w0.pos.z; seen.game.grace(0);
  for (let i = 0; i < 40; i++) seen.game.update(0.1, seen.eye, seen.look);
  check(!!(w0.instance && w0.instance.fighting === seen.game.state), 'a grey wolf jumps you in plain sight');
  const t = fresh(2, 71);
  const s = t.game.state;
  s.level = 20; s.learned.hide = 100;
  const agg = wolf(t);
  t.stand(agg.roomVnum);
  t.eye.x = agg.pos.x + 2; t.eye.z = agg.pos.z; t.game.update(0.02, t.eye, t.look);
  s.fighting = null;
  t.say('hide');
  const hidden = !!(s.affectedBy & 65536);
  t.game.grace(0);
  for (let i = 0; i < 40; i++) t.game.update(0.1, t.eye, t.look);
  check(hidden && !(agg.instance && agg.instance.fighting === s), `hidden, ${agg.proto.short} (aggressive) leaves you be`);
  t.eye.x += 3; t.game.update(0.1, t.eye, t.look);
  check(!(s.affectedBy & 65536), 'and walking off the spot gives you away');
}

// ---------------------------------------------------------- the clock ----
console.log("\nTHE MUD'S CLOCK");
{
  const t = fresh();
  t.stand(3014);
  // update.c's sunlight lines, to someone outdoors, on the hour they strike.
  const SUN_LINES = [[4, 'The day has begun.'], [5, 'The sun rises in the east.'],
    [18, 'The sun slowly disappears in the west.'], [19, 'The night has begun.']];
  for (const [from, line] of SUN_LINES) {
    t.game.setMudHour(from);
    t.said.length = 0;
    for (let i = 0; i < 2400 && t.game.weather().hour === from; i++) t.game.update(0.05, t.eye, t.look);
    check(t.game.weather().hour === from + 1 && t.said.includes(line), `at ${from + 1}:00, "${line}"`, t.said.join(' | '));
  }
  // Two minutes an hour by day, one in the dark hours (20:00 to 5:00).
  const pace = (from) => { t.game.holdClock(from); t.game.holdClock(null); t.run(60); return t.game.clock(); };
  const day = pace(10);
  const night = pace(21);
  const late = pace(4.5);
  check(Math.abs(day - 10.5) < 0.01 && Math.abs(night - 22) < 0.01 && Math.abs(late - 5.25) < 0.01,
    'a minute is half an hour at 10:00, an hour at 21:00, and from 4:30 the last half of a dark hour and a quarter of 5:00',
    [day, night, late].map((h) => h.toFixed(3)).join(', '));
  // A page alone may hold the clock: the hour stays, and no sun rises in it.
  t.game.holdClock(12.5);
  t.said.length = 0;
  t.run(250);
  check(t.game.weather().hour === 12 && t.game.clock() === 12.5 && !t.said.some((l) => SUN_LINES.some(([, line]) => l === line)),
    'a held clock stays at 12:30 through two hours of weather', `${t.game.clock()}, ${t.said.join(' | ')}`);
  t.game.holdClock(null);
  t.run(60);
  check(Math.abs(t.game.clock() - 13) < 0.01, 'let go, it runs on from where it was held', t.game.clock().toFixed(3));
  // act_obj.c find_keeper: the shops keep the mud's hour. The jeweller opens 9 to 17.
  const keeper = t.game.mobs.find((s) => s.proto.vnum === 3009 && s.record.shop);
  const shopAt = { x: keeper.pos.x + 2, y: keeper.pos.y, z: keeper.pos.z };
  t.game.update(0.05, shopAt, { x: -1, y: 0, z: 0 });
  t.game.setMudHour(3);
  const shut = t.game.shopHere();
  const early = t.say('list');
  t.game.setMudHour(12);
  check(shut && !shut.open && /come back later/.test(early) && t.game.shopHere().open,
    "the jeweller is shut at 3:00 and open at noon, by the mud's hour", early);
}
// act_obj.c find_keeper looks in your room. The terminal's walker ends a step
// anywhere in a room, and from across his own bakery the baker was not there.
{
  const t = fresh();
  t.game.setMudHour(12);
  t.game.state.gold = 500;
  const baker = t.game.mobs.find((s) => s.proto.vnum === 3001 && s.record.shop);
  const c = built.rooms.get(baker.roomVnum).center;
  const ox = baker.pos.x - c.x; const oz = baker.pos.z - c.z; const r = Math.hypot(ox, oz) || 1;
  t.stand(baker.roomVnum, (-ox / r) * 4.3, (-oz / r) * 4.3);
  const away = Math.hypot(t.eye.x - baker.pos.x, t.eye.y - baker.pos.y, t.eye.z - baker.pos.z);
  const listed = t.say('list');
  const bought = t.say('buy pie');
  check(t.game.state.roomVnum === 3009 && away > 6 && /pie/.test(listed) && /You buy/.test(bought),
    'across the bakery from the baker, over 6 m, list and buy pie still work',
    `#${t.game.state.roomVnum}, ${away.toFixed(1)} m: ${listed.slice(0, 60)} | ${bought}`);
  t.stand(3013);
  const street = Math.hypot(t.eye.x - baker.pos.x, t.eye.y - baker.pos.y, t.eye.z - baker.pos.z);
  check(t.game.state.roomVnum === 3013 && street > 6 && t.say('list') === "You can't do that here.",
    'out on the street, over 6 m from the baker, list finds no shop', `#${t.game.state.roomVnum}, ${street.toFixed(1)} m`);
}

// -------------------------------------------------------------- skills ----
console.log('\nSKILLS');
{
  const t = fresh(2);
  const s = t.game.state;
  s.level = 12;
  s.learned.backstab = 100;
  s.learned.sneak = 100;
  const prey = t.game.mobs.find((m) => m.proto.vnum === 3065);   // a beggar
  t.stand(prey.roomVnum);
  t.game.update(0.02, { x: prey.pos.x + 1.2, y: prey.pos.y + 1.72, z: prey.pos.z }, { x: -1, y: 0, z: 0 });
  check(/piercing weapon/.test(t.say('backstab beggar')), 'backstab needs a piercing weapon');
  const dagger = t.obj(3020);
  s.inventory.push(dagger);
  t.say('wield dagger');
  s.wait = 0;
  t.say('backstab beggar');
  check(t.said.some((l) => /backstab/.test(l)), 'backstab lands with its own noun', t.said.join(' | '));
  check(s.wait === 24, 'and costs its 24-pulse wait');
  const w = fresh(3);
  w.stand(3001);
  check(/aren't fighting/.test(w.say('kick')), 'kick needs a fight');
  check(w.game.actions().some((a) => a.id === 'kick'), 'a warrior has kick on the skill bar');
  check(!fresh(3).game.actions().some((a) => a.id === 'backstab'), 'and no backstab');
}

// ------------------------------------------------------------ save.c ----
console.log('\nSAVE AND LOAD');
{
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const a = fresh(2, 21);
  installSave(a.game, { world, storage });
  a.stand(3014);
  const s = a.game.state;
  s.level = 7; s.exp = 7300; s.gold = 321; s.practice = 4; s.learned.steal = 44;
  s.condition = [3, 20, 30];
  const bag = a.obj(3032);
  bag.contains.push(a.obj(3009));
  s.inventory.push(bag);
  const dagger = a.obj(3020);
  s.inventory.push(dagger);
  a.say('wield dagger');
  a.say('save');
  const before = JSON.stringify({ ...serialize(s), savedAt: 0 });
  const b = fresh(3, 99);
  let landed = null;
  installSave(b.game, { world, storage, onRestore: (room) => { landed = room; } });
  check(b.game.loadSave(), 'a saved character loads');
  const after = JSON.stringify({ ...serialize(b.game.state), savedAt: 0, room: s.roomVnum });
  check(before === after, 'the round trip is exact: stats, skills, conditions, gear, containers');
  check(landed === 3014, 'and puts you back in the room you saved in', landed);
  check(b.game.state.equipment[WEAR.WIELD]?.vnum === 3020 && b.game.state.inventory[0].contains.length === 1,
    'wielded dagger and the pie in the bag both come back');
}

// ---------------------------------------------- aliases and the player file --
console.log('\nALIASES, KEPT WITH THE CHARACTER');
{
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const a = fresh(2, 21);
  installSave(a.game, { world, storage });
  a.stand(3014);
  check(!('aliases' in serialize(a.game.state)), 'a character with no aliases writes none, so its file is what it was');
  a.say('alias lx look;exits');
  a.say('alias go north;north');
  const file = serialize(a.game.state);
  check(JSON.stringify(file.aliases) === JSON.stringify({ lx: 'look;exits', go: 'north;north' }), 'the aliases are in the player file', JSON.stringify(file.aliases));
  a.say('save');
  const b = fresh(3, 99);
  installSave(b.game, { world, storage });
  b.stand(3001);
  b.say('alias old exits');
  check(b.game.loadSave(), 'a saved character loads');
  check(b.say('alias').split(' | ').slice(1).map((l) => l.split(/\s+/)[0]).join(' ') === 'go lx', 'and has the aliases it was saved with, not those it had', b.say('alias'));
  const lines = (line) => { b.say(line); return b.said.slice(); };
  check(JSON.stringify(lines('lx')) === JSON.stringify([...lines('look'), ...lines('exits')]) && lines('lx').length > 2, 'and they run');
  // A file whose aliases are not words with commands is refused, saying so, not half read.
  for (const bad of ['lx', ['look'], { lx: 7 }, null]) {
    let message = '';
    try { restore(b.game.state, { ...file, aliases: bad }, world, POS); } catch (error) { message = error.message; }
    check(/save\.js: aliases must map each word to its commands/.test(message), `aliases ${JSON.stringify(bad)} in a file are refused`, message);
  }
  // A file that names none leaves none.
  const { aliases, ...plain } = file;
  void aliases;
  restore(b.game.state, plain, world, POS);
  check(Object.keys(b.game.state.aliases).length === 0, 'a file with no aliases clears them');
}

// -------------------------------------------- combat: leash, group stop, flee --
console.log('\nCOMBAT: NO FLEEING AT FULL HEALTH');
{
  // 1. A wandering mobile caught over LEASH (26 m) from its starting room fights where it is,
  //    rather than sprinting back to its old anchor and making a standing player flee (-25 exp).
  const t = fresh(3, 42);
  t.stand(3014, 2.5, 0);
  t.game.grace(1e9);
  const fido = t.game.mobs.find((s) => !s.dead && !(s.proto.act & 2) && s.roomVnum === 3014);
  const far = built.rooms.get(3005).center;
  fido.pos = { x: t.eye.x + 2, y: t.eye.y - 1.72, z: t.eye.z };
  fido.anchor = { ...far }; // > 30 m away, as if it wandered here along a long corridor
  fido.travel = { from: 3005, to: 3014, door: 2, route: { points: [{ ...fido.pos }], level: 0, portal: null, to: 3014 }, run: false };
  fido.order = { kind: 'travel', route: fido.travel.route, run: false, wait: 0 };
  const flees = [];
  t.game.listen((e) => { if (e.kind === 'flee') flees.push(e.text); });
  const exp0 = t.game.state.exp;
  t.game.attackSlot(fido);
  fido.instance.hit = fido.instance.maxHit = 500;
  t.game.state.hit = t.game.state.maxHit = 500;
  t.run(8, 0.1);
  const distAfter = Math.hypot(fido.pos.x - t.eye.x, fido.pos.z - t.eye.z);
  check(flees.length === 0 && t.game.state.exp >= exp0 && distAfter < 5,
    'a wandering mobile caught > LEASH from its old room fights where it is and does not force a flee',
    `flees=${flees.length}, dist=${distAfter.toFixed(1)} m`);

  // 2. Two players fighting one wimpy mobile: when the mobile flees, stopFighting(mob, true)
  //    clears BOTH players so the second is not left fighting and fined -25 exp past BREAK.
  const nav = createNav({ layout, built, world });
  const mg = createGame({ world, layout, built, nav, seed: 42, server: {} });
  const mflees = [];
  let mobFled = false;
  mg.listen((e) => {
    if (e.kind === 'flee' && !e.from) mflees.push(e);
    if (e.kind === 'flee' && e.from) mobFled = true;
  });
  const a = createCharacter(2); a.name = 'Rook'; a.roomVnum = 3014; a.level = 20; a.hit = a.maxHit = 500; a.wimpy = 4;
  const b = createCharacter(0); b.name = 'Sienna'; b.roomVnum = 3014; b.level = 20; b.hit = b.maxHit = 500; b.wimpy = 5;
  const expA = a.exp; const expB = b.exp;
  const c14 = built.rooms.get(3014).center;
  const pcA = mg.addPlayer(a); pcA.position = { x: c14.x + 1.5, y: c14.y + 1.72, z: c14.z };
  const pcB = mg.addPlayer(b); pcB.position = { x: c14.x - 1.5, y: c14.y + 1.72, z: c14.z };
  const target = mg.mobs.find((s) => !s.dead && s.roomVnum === 3014 && !(s.proto.act & 2));
  target.pos = { x: c14.x, y: c14.y, z: c14.z };
  target.anchor = { ...target.pos };
  mg.withPlayer(pcA, () => mg.attackSlot(target));
  mg.withPlayer(pcB, () => mg.attackSlot(target));
  target.instance.act |= 128; // ACT_WIMPY
  target.instance.maxHit = 5000;
  for (let i = 0; i < 300 && !mobFled; i++) {
    target.instance.hit = 2000; // keep alive under half health until coin flip flees
    mg.tick(0.1);
  }
  for (let i = 0; i < 80; i++) mg.tick(0.1);
  check(mobFled, 'the wimpy mobile fled the square');
  check(!a.fighting && !b.fighting && mflees.length === 0 && a.exp === expA && b.exp === expB,
    'when a mobile flees a two-player fight, both players stop fighting and neither loses 25 exp',
    `a.fighting=${!!a.fighting}, b.fighting=${!!b.fighting}, playerFlees=${mflees.length}, exp=${a.exp}/${b.exp}`);

  // 3. Standing still against a foe > BREAK in the same room does not flee; walking away past BREAK still does.
  const t3 = fresh(3, 43);
  t3.stand(3014, 0, 0);
  t3.game.grace(1e9);
  const m3 = t3.game.mobs.find((s) => !s.dead && s.roomVnum === 3014 && !(s.proto.act & 2));
  m3.pos = { x: t3.eye.x + 18, y: t3.eye.y - 1.72, z: t3.eye.z };
  m3.anchor = { ...m3.pos };
  const f3 = [];
  t3.game.listen((e) => { if (e.kind === 'flee') f3.push(e.text); });
  t3.game.state.hit = t3.game.state.maxHit = 500;
  t3.game.attackSlot(m3);
  m3.instance.hit = m3.instance.maxHit = 500;
  t3.run(4, 0.1);
  check(f3.length === 0 && !!t3.game.state.fighting,
    'starting a fight with a mobile > 14 m away in the same room while standing still does not flee',
    `flees=${f3.length}`);
  // Now actually run away > 14 m.
  for (let i = 0; i < 40; i++) { t3.eye.x -= 0.7; t3.game.update(0.1, t3.eye, t3.look); }
  check(f3.length === 1 && /lose 25 exps/.test(f3[0]),
    'walking away past BREAK (14 m) still counts as fleeing (-25 exp)', f3[0]);
}

console.log(failures.length ? `\n${failures.length} check(s) failed:\n  ${failures.join('\n  ')}` : '\nall checks passed');
process.exit(failures.length ? 1 : 0);
