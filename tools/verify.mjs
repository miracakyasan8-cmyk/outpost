import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 5198, hmr: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls.local[0];
let browser;
const errors = [];
const watch = page => {
  page.on('pageerror', error => errors.push(error.stack ?? error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
};
const profile = page => page.evaluate(() => JSON.parse(localStorage.getItem('outpost.player.v3')));
const hook = page => page.evaluate(async () => {
  const entry = performance.getEntriesByType('resource').find(item => item.name.includes('GameEngine.ts'));
  const { GameEngine } = await import(entry.name);
  const start = GameEngine.prototype.startMatch;
  GameEngine.prototype.startMatch = function () { window.testMatch = this; start.call(this); };
});
const calm = page => page.evaluate(() => {
  const game = window.testMatch;
  game.roundState = 'live';
  game.roundTimer = 115;
  game.hp = 100;
  game.bots.bots.forEach(bot => { bot.cooldown = 999; });
});

try {
  const systemChrome = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ?? (process.platform === 'win32' ? path.join(process.env.PROGRAMFILES ?? 'C:\\Program Files', 'Google/Chrome/Application/chrome.exe') : '');
  browser = await chromium.launch({ ...(systemChrome && existsSync(systemChrome) ? { executablePath: systemChrome } : {}), args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1320, height: 820 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(18000);
  watch(page);
  await page.goto(url);
  await page.waitForSelector('.actor canvas[data-ready]');
  assert.equal(await page.locator('.actor img').count(), 0, 'The main-menu character must be rendered from its 3D game rig');

  // 1. Simplified Main Lobby & Bottom Bar
  assert.equal(await page.locator('h1').innerText(), 'REKABETÇİ');
  assert.deepEqual(await page.locator('nav button').allTextContents(), ['Oyna', 'Envanter', 'Mağaza', 'Ayarlar']);
  assert.deepEqual(await page.locator('footer button').allTextContents(), ['Tam ekran']);
  assert.equal(await page.getByText('Kontroller', { exact: true }).count(), 0);
  await page.locator('nav button').nth(3).click();
  assert.equal(await page.locator('.admin-entry-card').count(), 0, 'Normal players must not see the admin menu option');
  await page.locator('nav button').first().click();

  // 2. Expanded Profile Customization (Name + Avatar Logo + Showcase Skin)
  await page.locator('.user-profile').click();
  await page.waitForSelector('.avatar-picker-grid');
  await page.locator('.edit-name').click();
  await page.locator('dialog form input').fill('Fırtına');
  await page.keyboard.press('Enter');
  await page.locator('.avatar-choice').nth(2).click();
  await page.keyboard.press('Escape');
  await page.reload();
  await page.waitForSelector('.launch');
  const savedProfile = await profile(page);
  assert.equal(savedProfile.name, 'Fırtına');
  assert.equal(savedProfile.avatar, 'aegis');
  console.log('Profile customization & persistence OK');

  // 2b. Hidden admin trigger is consumed without changing the saved player name.
  await page.evaluate(async () => {
    const { PlayerStore, STORE_KEY } = await import('/src/game/progression/PlayerStore.ts');
    const prior = localStorage.getItem(STORE_KEY);
    const values = new Map([[STORE_KEY, prior]]);
    const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
    const store = new PlayerStore(storage);
    if (store.canRevealAdminEntry) throw new Error('Normal profile unexpectedly has the hidden admin menu');
    const originalName = store.snapshot().name;
    const playerId = store.playerId;
    const consumed = store.submitName('adminforgame');
    if (!consumed || !store.canRevealAdminEntry) throw new Error('Hidden admin menu trigger did not activate');
    if (store.snapshot().name !== originalName) throw new Error('Admin trigger overwrote the player name');
    if (JSON.stringify(store.snapshot()).toLowerCase().includes('adminforgame')) throw new Error('Admin trigger was stored in the player profile');
    if (values.get(STORE_KEY) !== prior) throw new Error('Admin trigger wrote to profile storage');
    if (!/^[0-9a-f-]{36}$/i.test(playerId)) throw new Error('Persistent player identifier was not created');
    const newName = store.submitName('Yeniİsim');
    if (newName || store.snapshot().name !== 'Yeniİsim') throw new Error('Normal name changes no longer work');
    store.applyAdminProfile({ credits: 123456, xp: 49500 });
    const restored = new PlayerStore(storage).snapshot();
    if (restored.credits !== 123456 || restored.stats.xp !== 49500) throw new Error('Server-validated credits/XP did not persist locally');
  });
  console.log('Admin trigger preserves player name and local profile data');
  await page.locator('.user-profile').click();
  await page.waitForSelector('.avatar-picker-grid');
  await page.locator('.edit-name').click();
  await page.locator('dialog form input').fill('adminforgame');
  await page.keyboard.press('Enter');
  assert.equal((await profile(page)).name, 'Fırtına', 'Admin reveal phrase must never become the displayed name');
  await page.keyboard.press('Escape');
  await page.locator('nav button').nth(3).click();
  await page.waitForSelector('.admin-entry-card');
  await page.locator('.admin-entry-card button').click();
  await page.waitForSelector('#admin-password');
  assert.equal(await page.locator('#admin-password').getAttribute('type'), 'password');
  assert.equal(await page.locator('#admin-password').isDisabled(), true, 'Admin actions stay closed when the backend is not configured');
  await page.getByRole('button', { name: 'Kapat', exact: true }).click();
  await page.locator('nav button').first().click();
  console.log('Hidden admin menu visibility and password gate OK');

  // 3. Rarity Pool (10 + 50 + 25 + 27 + 11 + 3 + 2) & rarity-tier geometry
  await page.evaluate(async () => {
    const check = (cond, msg) => { if (!cond) throw new Error(msg); };
    const { getRarityCounts, getSkinDef, getSkinGeometryMod, RARITIES, SKIN_CATALOG } = await import('/src/game/progression/skinCatalog.ts');
    const { SkinGenerator } = await import('/src/game/weapons/SkinGenerator.ts');
    const { WeaponViewModel } = await import('/src/game/weapons/WeaponViewModel.ts');
    const counts = getRarityCounts();
    check(counts.common === 10, `Expected 10 common, got ${counts.common}`);
    check(counts.rare === 50, `Expected 50 rare, got ${counts.rare}`);
    check(counts.super_rare === 25, `Expected 25 super_rare, got ${counts.super_rare}`);
    check(counts.epic === 27, `Expected 27 epic, got ${counts.epic}`);
    check(counts.legendary === 11, `Expected 11 legendary, got ${counts.legendary}`);
    check(counts.mythic === 3, `Expected 3 mythic, got ${counts.mythic}`);
    check(counts.elite === 2, `Expected 2 mysterious skins, got ${counts.elite}`);
    check(SKIN_CATALOG.length === 128, 'Expected 128 collectible skins');
    check(new Set(SKIN_CATALOG.map(s => s.id)).size === SKIN_CATALOG.length, 'Skin IDs must remain unique');
    for (const oldId of ['glock18_rare_01', 'deagle_sr_01', 'mp9_epic_01', 'ak47_elite_sovereign', 'awp_mythic_prism']) {
      check(!!getSkinDef(oldId), `Existing owned skin id must remain valid: ${oldId}`);
    }
    for (const newId of ['glock18_epicx_03', 'deagle_epicx_03', 'mp9_epicx_03', 'ak47_epicx_03', 'awp_epicx_03']) {
      check(!!getSkinDef(newId), `New themed skin must exist: ${newId}`);
    }
    for (const caseId of ['vanguard', 'sandstorm']) {
      const { casePool, CASES } = await import('/src/game/progression/catalog.ts');
      check(Math.abs(Object.values(CASES[caseId].odds).reduce((a, b) => a + b, 0) - 100) < 0.001, `${caseId} odds must sum to 100`);
      const pool = casePool(caseId);
      for (const rarity of ['common', 'super_rare', 'rare', 'epic', 'legendary', 'mythic', 'elite']) {
        check(pool.some(s => s.rarity === rarity), `${caseId} is missing ${rarity} skins`);
      }
      check(pool.every(s => s.caseId === caseId), `${caseId} must only roll from its own pool`);
    }

    const gen = new SkinGenerator();
    for (const skin of SKIN_CATALOG.filter(s => RARITIES[s.rarity].order >= RARITIES.epic.order)) {
      const geometryMod = getSkinGeometryMod(skin.id);
      check(!!geometryMod, `Epic+ skin needs a cosmetic geometry mod: ${skin.id}`);
      const mats = gen.getMaterialSet(skin.weapon, skin.id);
      check(!!mats.body.map && !!mats.body.normalMap && !!mats.body.roughnessMap, `Detailed material maps missing for ${skin.id}`);
      check(mats.body.emissiveMap?.userData.surfaceFlow === true, `Animated surface map missing for ${skin.id}`);
      const item = WeaponViewModel.displayItem(skin.weapon, mats, skin.id);
      check(item.children.length > 10, `High-tier 3D geometry missing for ${skin.id}`);
      check(item.children.some(child => child.name === `skin-addon-${geometryMod}`), `3D cosmetic group missing for ${skin.id}`);
      const flow = mats.body.emissiveMap;
      const before = flow.offset.x;
      WeaponViewModel.animateAddon(item, 1);
      WeaponViewModel.animateAddon(item, 2);
      check(flow.offset.x !== before, `Surface animation must advance for ${skin.id}`);
    }
    for (const skin of SKIN_CATALOG.filter((entry, index, list) => list.findIndex(s => s.pattern === entry.pattern) === index)) {
      const mats = gen.getMaterialSet(skin.weapon, skin.id);
      const textured = skin.pattern === 'wood_grain' ? mats.furniture : mats.body;
      check(!!textured.map && !!textured.normalMap, `Pattern material missing for ${skin.pattern}`);
    }
    gen.dispose();
  });
  console.log('128-skin rarity pools, PBR maps, moving Epic+ finishes & cosmetic geometry OK');

  // 3b. Silent case-opening gates & proportional redistribution (never exposed in UI)
  await page.evaluate(async () => {
    const check = (cond, msg) => { if (!cond) throw new Error(msg); };
    const { drawSkinFromCase } = await import('/src/game/progression/catalog.ts');
    const { PlayerStore } = await import('/src/game/progression/PlayerStore.ts');
    const { getSkinDef } = await import('/src/game/progression/skinCatalog.ts');
    const highTiers = new Set(['legendary', 'mythic', 'elite']);

    // Deterministic boundary draws with controlled randomness
    const r95 = () => 97.1 / 99.3;
    check(drawSkinFromCase('vanguard', r95, 14).rarity === 'epic', 'Legendary must stay gated below 15 opens');
    check(drawSkinFromCase('vanguard', r95, 15).rarity === 'legendary', 'Legendary must unlock at the 15th open');
    const r985 = () => 99.5 / 99.9;
    check(drawSkinFromCase('vanguard', r985, 24).rarity === 'legendary', 'Mythic must stay gated below 25 opens');
    check(drawSkinFromCase('vanguard', r985, 25).rarity === 'mythic', 'Mythic must unlock at the 25th open');
    check(drawSkinFromCase('vanguard', () => 0.999999, 34).rarity === 'mythic', 'Elite must stay gated below 35 opens');
    check(drawSkinFromCase('vanguard', () => 0.999999, 35).rarity === 'elite', 'Elite must unlock at the 35th open');

    // Redistribution: early draws never leak a gated tier
    for (let i = 0; i < 400; i++) {
      check(!highTiers.has(drawSkinFromCase('vanguard', Math.random, 3).rarity), 'Gated tier leaked into early draws');
    }

    // Counter persists silently through real store openings
    const base = {
      name: 'T', avatar: 'raven', credits: 200000,
      showcase: { weapon: 'ak47', variant: 'default' },
      equipped: { glock18: 'default', deagle: 'default', mp9: 'default', ak47: 'default', awp: 'default' },
      unlocked: {}, favorite: 'ak47', settings: {},
      match: { team: 'CT', mode: 'competitive', difficulty: 'medium' },
      stats: { played: 0, won: 0, kills: 0, headshots: 0, xp: 0 }, opens: 0,
    };
    const records = new Map([['outpost.player.v3', JSON.stringify(base)]]);
    const mem = { getItem: key => records.get(key) ?? null, setItem: (key, value) => { records.set(key, value); } };
    const store = new PlayerStore(mem);
    for (let i = 0; i < 14; i++) {
      const drop = store.openCase('vanguard');
      check(drop && !highTiers.has(getSkinDef(drop.skinId).rarity), `Gate broken on open #${i + 1}`);
    }
    check(JSON.parse(records.get('outpost.player.v3')).opens === 14, 'Open counter must persist to storage');
    for (let i = 14; i < 24; i++) {
      const rarity = getSkinDef(store.openCase('vanguard').skinId).rarity;
      check(rarity !== 'mythic' && rarity !== 'elite', `Mythic/elite leaked on open #${i + 1}`);
    }
  });
  console.log('Silent case-opening gates & weighted redistribution OK');

  // 4. 3D Shop (2 Cases), 3D Opening Animation & Inventory Unlock Integration
  await page.locator('nav button').nth(2).click();
  await page.waitForSelector('.case-3d-card');
  assert.equal(await page.locator('.case-3d-card').count(), 2);
  assert.equal(await page.locator('.case-3d-canvas').count(), 2);
  assert.equal(await page.locator('.vault-header .inventory-count').count(), 0);
  assert.ok(!(await page.locator('.fine-print').innerText()).includes('Havuz dağılımı'));
  await page.locator('.case-3d-card').first().locator('.secondary-btn').click();
  await page.waitForSelector('.case-inspect-top');
  assert.ok(await page.locator('.preview-skin-btn').count() > 10, 'Case contents should expose 3D previews for locked skins');
  await page.locator('.preview-skin-btn').first().click();
  await page.waitForSelector('.skin-inspection canvas');
  await page.waitForFunction(() => document.querySelector('.skin-inspection canvas')?.dataset.ready === 'true');
  assert.ok(await page.locator('.skin-preview-copy h2').innerText());
  await page.locator('.skin-preview-controls button').nth(2).click();
  await page.locator('.skin-inspection canvas').dispatchEvent('wheel', { deltaY: -80 });
  const previewBounds = await page.locator('.skin-inspection canvas').boundingBox();
  await page.mouse.move(previewBounds.x + previewBounds.width * 0.45, previewBounds.y + previewBounds.height * 0.52);
  await page.mouse.down();
  await page.mouse.move(previewBounds.x + previewBounds.width * 0.62, previewBounds.y + previewBounds.height * 0.5);
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await page.waitForSelector('.skin-inspection', { state: 'detached' });
  await page.locator('.case-3d-card').first().locator('.primary-btn').click();
  await page.waitForSelector('.case-open-canvas');
  await page.locator('.skip-open-btn').click();
  await page.waitForSelector('.case-reveal-info');
  await page.locator('.reveal-actions button').nth(1).click(); // Vitrin Skini Yap
  const afterDrop = await profile(page);
  assert.equal(afterDrop.credits, 2250);
  const droppedSkinId = afterDrop.showcase.variant;
  assert.ok(droppedSkinId !== 'default');
  assert.ok(afterDrop.unlocked[droppedSkinId] >= 1);
  await page.keyboard.press('Escape');

  // Check Inventory 5 base weapons -> click dropped weapon -> unlocked vs locked skins
  await page.locator('nav button').nth(1).click();
  assert.equal(await page.locator('.weapon-card').count(), 5);
  for (const src of await page.locator('.weapon-card img').evaluateAll(imgs => imgs.map(i => i.getAttribute('src')))) {
    assert.ok(src.includes('-default.webp'));
  }
  const weaponOrder = ['glock18', 'deagle', 'mp9', 'ak47', 'awp'];
  const droppedIdx = weaponOrder.indexOf(afterDrop.showcase.weapon);
  await page.locator('.weapon-card').nth(droppedIdx).click();
  await page.waitForSelector('.skin-catalog-grid');
  assert.ok((await page.locator('.finish-card.unlocked-item').count()) >= 2);
  assert.ok((await page.locator('.finish-card.locked').count()) >= 10);
  await page.locator('.finish-card .icon-preview-btn').first().click();
  await page.waitForFunction(() => document.querySelector('.skin-inspection canvas')?.dataset.ready === 'true');
  await page.locator('.skin-preview-controls button').nth(1).click();
  await page.keyboard.press('Escape');
  await page.waitForSelector('.skin-inspection', { state: 'detached' });
  await page.keyboard.press('Escape');
  console.log('3D Shop, case opening animation, drop unlock & inventory integration OK');

  // 5. Keybindings
  await page.locator('nav button').nth(3).click();
  await page.getByRole('tab', { name: 'Tuş Atamaları' }).click();
  await page.locator('.binding-assign').first().click();
  await page.keyboard.press('i');
  assert.equal((await profile(page)).settings.bindings.forward, 'KeyI');
  await page.getByRole('button', { name: 'Tümünü sıfırla' }).click();
  await page.locator('.binding-assign').nth(13).click();
  await page.keyboard.press('b');
  assert.equal((await profile(page)).settings.bindings.buy, 'KeyB');

  // 6. Tactical Team AI, Varied Routes, Every-Round C4 & Kill Effects
  await page.evaluate(async () => {
    const check = (cond, msg) => { if (!cond) throw new Error(msg); };
    const { BotManager } = await import('/src/game/entities/BotManager.ts');
    const { buildDeOutpost } = await import('/src/game/map/DeOutpostBuilder.ts');
    const { Scene, Vector3 } = await import('/node_modules/three/build/three.module.js');
    const scene = new Scene();
    const map = buildDeOutpost(scene);
    const bots = new BotManager(scene, map);

    const strategies = new Set();
    const formations = new Set();
    for (let r = 1; r <= 5; r++) {
      const carrierSlot = r % 5;
      bots.spawnTeams('CT', r, false, 'medium', carrierSlot);
      strategies.add(bots.plan.tStrategy);
      formations.add(bots.plan.ctFormation);
      const carrier = bots.getBombCarrier();
      check(!!carrier && carrier.slotIndex === carrierSlot, `Round ${r} C4 carrier missing`);
      check(carrier.model.pack.visible === true, '3D C4 pack must be visible on carrier');
    }
    check(strategies.size >= 3, 'Bots must vary T routes across rounds');
    check(formations.size >= 2, 'CT bots must vary defensive setups across rounds');

    // Objective check for A & B
    const human = { id: 'player', team: 'CT', pos: new Vector3(0, 0, -34), eyePos: new Vector3(0, 1.6, -34), alive: false, hasBomb: false, yaw: 0 };
    for (const site of ['A', 'B']) {
      bots.spawnTeams('CT', 1, true, 'medium', 1);
      bots.plan.setSite(site);
      const attack = bots.bots.filter(b => b.team === 'T');
      const defend = bots.bots.filter(b => b.team === 'CT');
      const objective = { planted: false, site: null, pos: null, seconds: 40 };
      let done = false;
      for (let tick = 0; tick < 65 * 25 && !done; tick++) {
        bots.bots = objective.planted ? defend : attack;
        bots.update(1 / 25, false, human, objective, {
          step() {},
          shot() {},
          plant(bot, where) { Object.assign(objective, { planted: true, site: where, pos: bot.pos.clone() }); },
          defuse() { done = true; },
        });
      }
      check(done && objective.site === site, `Objective completion failed for site ${site}`);
    }
    bots.dispose();
  });
  console.log('Tactical AI multi-route, C4 carrier assignment & A/B objectives OK');

  // 7. Match HUD, Pre-Match Skin Lock, Kill Effect & Multi-Round C4
  await hook(page);
  await page.locator('nav button').first().click();
  await page.locator('.launch').click();
  assert.equal(await page.locator('.mode-choice').nth(1).isDisabled(), true, 'Online stays disabled without a configured room server');
  await page.getByText(/VITE_ROOM_SERVER_URL/).waitFor();
  await page.getByRole('button', { name: 'Kapat' }).click();
  await page.locator('.launch').click();
  await page.locator('.mode-choice').first().click();
  const botSelectors = page.locator('.bot-settings-controls .select-face');
  assert.equal(await botSelectors.count(), 3, 'bot setup exposes team, difficulty, and behavior style');
  await botSelectors.nth(0).click();
  await page.getByRole('option').last().click(); // T team
  await botSelectors.nth(1).click();
  await page.getByRole('option', { name: 'Uzman' }).click();
  await botSelectors.nth(2).click();
  await page.getByRole('option', { name: 'Saldırgan' }).click();
  assert.equal((await profile(page)).match.difficulty, 'expert');
  assert.equal((await profile(page)).match.botStyle, 'aggressive');
  await page.locator('.bot-start').click();
  await page.waitForSelector('.match-hud');
  await calm(page);

  const hudText = await page.locator('.match-hud').innerText();
  for (const forbidden of ['FPS', 'K/D', 'TAM İSABET', 'SAPMA', 'İncele', 'Skin', 'SATIN AL', 'm/s']) {
    assert.ok(!hudText.includes(forbidden), `Unexpected HUD text: ${forbidden}`);
  }
  const hasC4InTeam = await page.evaluate(() => {
    const g = window.testMatch;
    return g.hasBomb || !!g.bots.getBombCarrier();
  });
  assert.equal(hasC4InTeam, true);
  assert.ok((await page.locator('.hud-c4-carrier').count()) === 1);

  // Test Kill Effect (world shockwave only; kill info lives exclusively in the feed)
  const ringsCreated = await page.evaluate(() => {
    const g = window.testMatch;
    const enemy = g.bots.bots.find(b => b.team !== g.playerTeam && b.alive);
    g.effects.spawnKillEffect(enemy.position, true);
    g.emitSnapshot();
    return g.effects.rings.length;
  });
  assert.ok(ringsCreated >= 1);
  assert.equal(await page.locator('.kill-notice').count(), 0);

  // 7b. Top-right Kill Feed: stacking, max cap, distinct weapon colors, expiry (4-5s), and real lethal hook
  const feedCheck = await page.evaluate(async () => {
    const { WEAPON_FEED_THEMES, KILL_FEED_TTL, KILL_FEED_MAX } = await import('/src/game/weapons/killFeedTheme.ts');
    const { buildWeaponRig } = await import('/src/game/weapons/WeaponModels.ts');
    const { AgentKit, AgentRig } = await import('/src/game/entities/AgentRig.ts');
    const accents = new Set(Object.values(WEAPON_FEED_THEMES).map(t => t.accent));
    if (accents.size !== 6) throw new Error('Expected 6 distinct weapon kill-feed accent colors');
    if (KILL_FEED_TTL < 4 || KILL_FEED_TTL > 5) throw new Error(`Expected 4-5s TTL, got ${KILL_FEED_TTL}`);

    // Verify all 6 detailed weapon rigs & costume isolation
    for (const id of ['glock18', 'deagle', 'mp9', 'ak47', 'awp', 'knife']) {
      const rig = buildWeaponRig(id);
      let meshCount = 0;
      rig.root.traverse(n => { if (n.isMesh) meshCount++; });
      if (meshCount < 18) throw new Error(`Weapon ${id} expected detailed mesh count, got ${meshCount}`);
      for (const list of Object.values(rig.parts)) {
        if (list.some(m => m.userData.costume)) throw new Error(`Costume mesh leaked into skin bucket on ${id}`);
      }
    }

    // Verify detailed CT/T AgentRig across all 5 weapons & preserved 7 hitboxes
    const kit = new AgentKit();
    for (const team of ['CT', 'T']) {
      for (const wp of ['glock18', 'deagle', 'mp9', 'ak47', 'awp']) {
        const rig = new AgentRig(kit, `${team}_${wp}`, team, wp, true);
        if (rig.hitMeshes.length !== 7) throw new Error(`Expected 7 hitboxes on ${team} ${wp}`);
        rig.animate(0.05, 3.2, false, 0.5, 0.8, true);
        rig.animate(0.05, 0, true, 0, 0, true);
      }
    }
    kit.dispose();

    const g = window.testMatch;
    g.killFeed = [];
    const sample = [
      ['Yaman', 'CT', 'Demir', 'T', 'glock18', 'Glock-18', false, false],
      ['Bora', 'T', 'Kerem', 'CT', 'deagle', 'Desert Eagle', true, false],
      ['Arda', 'CT', 'Sarp', 'T', 'mp9', 'MP9', false, false],
      ['Fırtına', 'T', 'Atlas', 'CT', 'ak47', 'AK-47', true, true],
      ['Deniz', 'CT', 'Volkan', 'T', 'awp', 'AWP', true, false],
      ['Fırtına', 'T', 'Yaman', 'CT', 'knife', 'Bıçak', false, true],
    ];
    for (const [k, kt, v, vt, wid, wn, hs, pk] of sample) {
      g.pushKillFeed(k, kt, v, vt, wid, wn, hs, pk, false);
    }
    g.emitSnapshot();
    return { count: g.killFeed.length, max: KILL_FEED_MAX };
  });
  assert.equal(feedCheck.count, feedCheck.max);
  await page.waitForSelector('.kill-feed-row');
  const feedBox = await page.locator('.kill-feed').boundingBox();
  assert.ok(feedBox && feedBox.x > 700 && feedBox.y < 60, 'Kill feed must sit at top-right');
  const rowColors = await page.locator('.kill-feed-row').evaluateAll(rows =>
    rows.map(r => getComputedStyle(r).getPropertyValue('--kf-accent').trim())
  );
  assert.equal(rowColors.length, 5);
  assert.equal(new Set(rowColors).size, 5, 'Each visible weapon row should have its own accent color');
  // Verify smooth expiry & auto-removal
  await page.evaluate(() => {
    const g = window.testMatch;
    g.killFeed = g.killFeed.map(e => ({ ...e, age: e.ttl - 0.1 }));
    g.emitSnapshot();
  });
  await page.waitForFunction(() => document.querySelectorAll('.kill-feed-row').length === 0, null, { timeout: 6000 });
  console.log('Top-right weapon-colored kill feed, expiry & detailed 3D weapon/agent rigs OK');

  // Buy menu has no skin switcher
  await page.keyboard.press('b');
  await page.waitForSelector('.buy-view');
  assert.equal(await page.locator('.buy-view select').count(), 0);
  await page.keyboard.press('b');
  await page.waitForSelector('.match-hud');

  // Pause menu: round-reset removed, leaving home requires explicit confirmation
  await page.keyboard.press('Escape');
  await page.waitForSelector('.pause-view');
  assert.equal(await page.getByText('Raundu sıfırla').count(), 0);
  await page.locator('.pause-buttons button', { hasText: 'Ana menü' }).click();
  await page.waitForSelector('.game-dialog');
  assert.ok((await page.locator('.game-dialog').innerText()).includes('hiçbir ödül almayacaksın'));
  await page.locator('.game-dialog button', { hasText: 'İptal' }).click();
  await page.waitForTimeout(250);
  assert.equal(await page.locator('.pause-view').count(), 1);

  // Reset keybindings cleanly for mobile & future runs
  await page.getByRole('tab', { name: 'Tuş Atamaları' }).click();
  await page.getByRole('button', { name: 'Tümünü sıfırla' }).click();
  await page.locator('.pause-buttons .primary-btn').click();
  await page.waitForSelector('.match-hud');
  console.log('Clean HUD, kill effect, pause cleanup & leave-match confirmation OK');

  // 8. Multi-Touch Mobile Controls
  const mobileCtx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const mobile = await mobileCtx.newPage();
  mobile.setDefaultTimeout(18000);
  watch(mobile);
  await mobile.goto(url);
  await mobile.waitForSelector('.launch');
  await mobile.locator('nav button').nth(2).tap();
  await mobile.waitForSelector('.case-3d-card');
  await mobile.locator('.case-3d-card').first().locator('.secondary-btn').tap();
  await mobile.waitForSelector('.case-inspect-top');
  await mobile.locator('.preview-skin-btn').first().tap();
  await mobile.waitForFunction(() => document.querySelector('.skin-inspection canvas')?.dataset.ready === 'true');
  const mobilePreviewWidth = await mobile.locator('.skin-preview-stage').evaluate(el => el.getBoundingClientRect().width);
  assert.ok(mobilePreviewWidth <= 844, '3D preview should fit a mobile viewport');
  await mobile.locator('.skin-preview-controls button').nth(2).tap();
  await mobile.keyboard.press('Escape');
  await mobile.waitForSelector('.skin-inspection', { state: 'detached' });
  await mobile.locator('nav button').first().tap();
  await mobile.waitForSelector('.launch');
  await hook(mobile);
  await mobile.locator('.launch').tap();
  await mobile.locator('.mode-choice').first().tap();
  await mobile.locator('.bot-start').tap();
  await mobile.waitForSelector('.match-hud');
  await calm(mobile);
  const stick = await mobile.locator('.thumbstick').boundingBox();
  const fire = await mobile.locator('.touch-fire').boundingBox();
  const cdp = await mobileCtx.newCDPSession(mobile);
  const sx = stick.x + stick.width / 2, sy = stick.y + stick.height / 2;
  const fx = fire.x + fire.width / 2, fy = fire.y + fire.height / 2;
  const lx = 500, ly = 165;
  const start = await mobile.evaluate(() => {
    const g = window.testMatch;
    return { x: g.player.position.x, z: g.player.position.z, yaw: g.player.yaw, pitch: g.player.pitch, ammo: g.getActiveWeapon().ammo };
  });
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ id: 1, x: sx, y: sy }, { id: 2, x: fx, y: fy }, { id: 3, x: lx, y: ly }],
  });
  await mobile.waitForTimeout(90);
  for (let step = 1; step <= 6; step++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { id: 1, x: sx + 30, y: sy },
        { id: 2, x: fx + step * 6, y: fy - step * 3 },
        { id: 3, x: lx + step * 9, y: ly + step * 4 },
      ],
    });
    await mobile.waitForTimeout(45);
  }
  const during = await mobile.evaluate(() => {
    const g = window.testMatch;
    return {
      fire: g.input.isActionDown('fire'),
      move: g.input.movement().right,
      x: g.player.position.x,
      z: g.player.position.z,
      yaw: g.player.yaw,
      pitch: g.player.pitch,
      ammo: g.getActiveWeapon().ammo,
    };
  });
  assert.equal(during.fire, true);
  assert.ok(during.move > 0.5);
  assert.ok(Math.hypot(during.x - start.x, during.z - start.z) > 0.2);
  assert.ok(Math.abs(during.yaw - start.yaw) + Math.abs(during.pitch - start.pitch) > 0.05);
  assert.ok(during.ammo < start.ammo);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await mobile.waitForTimeout(90);
  assert.equal(await mobile.evaluate(() => window.testMatch.input.isActionDown('fire')), false);
  console.log('Multi-touch movement + look + held fire OK');

  assert.deepEqual(errors, []);
  console.log('All 6 feature checks passed!');
} finally {
  await browser?.close();
  await server.close();
}
