import { UPGRADES, AUGMENT_CATEGORIES } from '../systems/UpgradeSystem.js';
import { PLAYER_SHIPS } from '../render/PlayerFleet.js';
import { WEAPON_AUDIO } from '../core/AudioManager.js';
import { header } from './WorkspaceWindows.js';
import { WorkspaceControls, tuningRow } from './WorkspaceControls.js';
import { TUNING_SCHEMA, TUNING_CATEGORIES } from '../core/TuningRegistry.js';
import { ULTRA_TUNING_KEYS } from '../config/abilities.js';
import './testing-grounds.css';
import './ultra-ultimate.css';

const SCENES = [
  ['sandbox', 'OPEN TEST RANGE'], ['approach1', '01 / OUTER APPROACH'],
  ['tower1', '01 / OUTER DEFENSE TOWER'], ['approach2', '02 / MIDRIFT APPROACH'],
  ['tower2', '02 / MIDRIFT PRESSURE TOWER'], ['approach3', '03 / CITADEL APPROACH'],
  ['tower3', '03 / INNER CITADEL'], ['approach4', '04 / INHIBITOR APPROACH'],
  ['inhibitor', '04 / INHIBITOR CORE'], ['boss', '05 / THE RIFT ADMIRAL'],
  ['escape', '06 / FINAL ESCAPE · LOAD TO RETRY'],
];
const TOGGLES = [
  ['godMode', 'GOD MODE', 'Ignore combat damage. Turn off to test survival.'],
  ['infiniteBoost', 'INFINITE BOOST', 'Keep the engine reserve full.'],
  ['unlimitedRolls', 'UNLIMITED ROLLS', 'Remove barrel-roll recovery.'],
  ['autoFire', 'AUTO FIRE', 'Hold the trigger for your entire build.'],
  ['freezeEnemies', 'FREEZE SHIPS', 'Hold enemy ships still. Boss patterns keep running.'],
  ['trail', 'VOXEL EXHAUST', 'Show the long, glowing engine trail.'],
];
const fmt = (number) => Number.isFinite(Number(number)) ? Math.round(Number(number)).toLocaleString() : '—';
const option = ([value, label]) => `<option value="${value}">${label}</option>`;

/** The visible, keyboard-accessible control room for the isolated test run. */
export class TestingGroundsPanel {
  constructor(testing) {
    this.testing = testing;
    const labAccess = new URLSearchParams(location.search).get('lab');
    // ?lab=1 retains the existing auto-enter workflow in main.js. The
    // reveal-only variant lets automated title/menu flows exercise the same
    // unlocked controls without beginning a test run during boot.
    this.devAccess = labAccess === '1' || labAccess === 'unlock';
    this.unlocked = this.devAccess;
    this.secretArmed = false;
    this.secretBuffer = '';
    this.activeTab = 'pilot';
    this.search = '';
    this.category = 'ALL';
    this.rarity = 'ALL';
    this.lastMessage = 'Isolated test run · No progress saved';
    this.root = document.createElement('div');
    this.root.id = 'labDesktop';
    this.root.hidden = true;
    document.body.append(this.root);

    this.dialog = document.createElement('dialog');
    this.dialog.id = 'testingGroundsPanel';
    this.dialog.className = 'labConsole';
    this.dialog.dataset.panel = 'main';
    this.dialog.setAttribute('aria-labelledby', 'labTitle');
    this._wireAccess();
    this._addEntrances();
  }

  // Ordinary runs need only the access affordances and the unlock listener.
  // Build the catalogues and delegated controls once, on first use.
  prepare() {
    if (this.tools) return;
    this.dialog.innerHTML = `
      ${header('Testing grounds',true)}
      <div class="labWorkspace">
        <nav class="labNav" aria-label="Testing tools" role="tablist">
          ${[['pilot', '01', 'PILOT', 'Ships & survival'], ['augments', '02', 'AUGMENTS', 'Build anything'], ['arena', '03', 'ARENA', 'Spawn & challenge'], ['effects', '04', 'EFFECTS', 'Light & sound'], ['tuning', '05', 'TUNING', 'Live parameters'], ['debug', '06', 'DEBUG', 'Gizmos & tools']].map(([id, n, name, hint]) => `
            <button type="button" class="labTab" id="labTab-${id}" role="tab" data-tab="${id}" aria-controls="labPage-${id}" aria-selected="false"><small>${n}</small><strong>${name}</strong><span>${hint}</span></button>`).join('')}
        </nav>
        <div class="labPages">
          <section class="labPage" id="labPage-pilot" role="tabpanel" aria-labelledby="labTab-pilot">
            <div class="labSectionHead"><div><span class="labEyebrow">FLIGHT / SURVIVAL</span><h3>Pilot overrides</h3></div><span class="labPill">SOLO</span></div>
            <div class="labToggleGrid">${TOGGLES.map(([id, label, desc]) => `<label class="labToggle"><input type="checkbox" data-setting="${id}"><span class="labSwitch" aria-hidden="true"></span><span><strong>${label}</strong><small>${desc}</small></span></label>`).join('')}</div>
            <div class="labSectionHead labSubhead"><h3>Ship selection</h3><span>COSMETIC</span></div>
            <div class="labShips">${PLAYER_SHIPS.map((ship, index) => `<button type="button" class="labShip" data-lab-ship="${ship.id}" aria-pressed="false"><small>HULL 0${index + 1}</small><img alt="" hidden><strong>${ship.name}</strong><span>${ship.tagline}</span></button>`).join('')}</div>
            <div class="labControlRow"><label>PLAYER LEVEL<select id="labXPLevel">${Array.from({ length: 18 }, (_, i) => option([i + 1, `LEVEL ${i + 1}`])).join('')}</select></label><button type="button" data-action="xp">SET LEVEL</button></div>
            <div class="labActionGrid"><button type="button" data-action="restore">RESTORE HULL + SHIELD</button><button type="button" data-action="damage">TAKE 40 DAMAGE</button><button type="button" data-action="shield">BREAK SHIELD</button><button type="button" data-action="dodge">TRIGGER PERFECT DODGE</button></div>
            <p class="labHint">Damage controls deliberately bypass god mode so you can test shield-break and low-health effects.</p>
            <div class="labActionGrid"><button type="button" data-action="identity">EDIT TEST PILOT NAME</button></div>
          </section>
          <section class="labPage" id="labPage-augments" role="tabpanel" aria-labelledby="labTab-augments" hidden>
            <div class="labSectionHead"><div><span class="labEyebrow">${Object.keys(UPGRADES).length} AUGMENTS / EVERY COMBINATION</span><h3>Augments</h3></div><span class="labPill" id="labBuildCount">0 STACKS</span></div>
            <div class="labPresets"><button type="button" data-action="testWallet">TEST WALLET +5,000</button><button type="button" data-preset="all">ALL ${Object.keys(UPGRADES).length} / RANK 1</button><button type="button" data-preset="arsenal">FULL ARSENAL</button><button type="button" data-preset="empty" class="labDanger">CLEAR BUILD</button></div>
            <div class="labAugmentFilters"><label class="labSearch"><span class="labVisuallyHidden">Search augments</span><input id="labAugmentSearch" type="search" placeholder="SEARCH NAME, EFFECT OR WEAPON…" autocomplete="off"></label><label><span class="labVisuallyHidden">Filter augment category</span><select id="labAugmentCategory"><option value="ALL">ALL CATEGORIES</option>${Object.keys(AUGMENT_CATEGORIES).map(id => option([id, id])).join('')}</select></label></div>
            <label>RARITY <select id="labAugmentRarity">${['ALL', 'STANDARD', 'RARE', 'ULTRA-RARE', 'MYTHIC'].map(id => option([id, id])).join('')}</select></label><div id="labAugmentList" class="labAugmentList"></div><p id="labNoAugments" class="labHint" hidden>No augments match that search.</p>
            <p class="labHint">Set any rank from 0–50. Zero removes that augment. Changes apply to your current ship immediately.</p>
          </section>
          <section class="labPage" id="labPage-arena" role="tabpanel" aria-labelledby="labTab-arena" hidden>
            <div class="labSectionHead"><div><span class="labEyebrow">EVERY ENCOUNTER / NO WAITING</span><h3>Encounter</h3></div><span class="labPill" id="labSceneLabel">TEST RANGE</span></div>
            <div class="labControlRow labSceneControls"><label>DESTINATION<select id="labScene">${SCENES.map(option).join('')}</select></label><button type="button" data-action="scene" class="labPrimary">LOAD · RESTART REQUIRED</button></div>
            <div class="labControlRow"><label>ADMIRAL PHASE<select id="labBossPhase">${[[1, '01 / RIFT ADMIRAL'], [2, '02 / RIFT UNLEASHED'], [3, '03 / NEXUS OVERDRIVE'], [4, '04 / TOTAL DOMINION']].map(option).join('')}</select></label><button type="button" data-action="phase">LOAD PHASE · REBUILD REQUIRED</button></div>
            <button type="button" data-action="intro">PLAY SELECTED BOSS INTRO</button>
            <div class="labActionGrid"><button type="button" data-action="victory">PREVIEW VICTORY</button><button type="button" data-action="defeat">PREVIEW DEATH</button></div>
            <p class="labHint">Choose a tower, Inhibitor or Admiral, then PLAY INTRO to watch its arrival. Scene changes keep your ship, augments and overrides. Load Final Escape to retry the collapse. Turn god mode and infinite boost off to test difficulty.</p>
            <div class="labSectionHead labSubhead"><h3>POPULATE THE RANGE</h3><span>SHIPS / TARGETS / DODGE PATTERNS</span></div>
            <div class="labControlRow"><label>ENEMY SHIP<select id="labEnemyType">${[['scout', 'SCOUT / MICRO RECON'], ['gunship', 'GUNSHIP'], ['heavy', 'HEAVY GUNNER'], ['elite', 'ELITE CAPTAIN'], ['shielder', 'SHIELD DRONE']].map(option).join('')}</select></label><label>COUNT<select id="labEnemyCount">${[1, 3, 5, 10].map(n => option([n, `${n} SHIP${n > 1 ? 'S' : ''}`])).join('')}</select></label><button type="button" data-action="enemy">SPAWN</button></div>
            <div class="labActionGrid"><button type="button" data-action="dummies">SPAWN TARGET DUMMIES</button><button type="button" data-action="bullets">SEND A BULLET FAN</button><button type="button" data-action="scrap">DROP SCRAP CACHE</button><button type="button" data-action="clear" class="labDanger">CLEAR ARENA</button></div>
            <div class="labControlRow"><label>RIFT HEAT<select id="labHeat">${[[1, '1 / COOL'], [3, '3 / HOT'], [6, '6 / BURNING'], [9, '9 / INFERNAL'], [12, '12 / OVERDRIVE']].map(option).join('')}</select></label><button type="button" data-action="heat">SET HEAT</button></div>
          </section>
          <section class="labPage" id="labPage-effects" role="tabpanel" aria-labelledby="labTab-effects" hidden>
            <div class="labSectionHead"><div><span class="labEyebrow">MAKE THE VOID SING</span><h3>LIGHT + SOUND LAB</h3></div><span class="labPill">18 WEAPON SOUNDS</span></div>
            <div class="labEffectCard"><div><h4>CINEMATIC BLOOM</h4><p>Dial in the neon glow. The scene default follows each encounter.</p></div><label class="labRange"><span id="labBloomValue">SCENE DEFAULT</span><input id="labBloom" type="range" min="0" max="1.5" step="0.05" value="0.8" aria-label="Bloom strength"></label><button type="button" data-action="bloomReset">SCENE DEFAULT</button></div>
            <div class="labActionGrid"><button type="button" data-action="fx">VOXEL EXPLOSION BURST</button><button type="button" data-action="dodge">PERFECT-DODGE EFFECTS</button><button type="button" data-action="blackArmor">ACTIVATE BLACK ARMOR</button><button type="button" data-action="blackArmorReset">RESET BLACK ARMOR</button></div>
            <p class="labHint">Use Pause and Step to inspect particles one tick at a time.</p>
            <div class="labSectionHead labSubhead"><h3>WEAPON SOUND BOARD</h3><span>CLICK TO AUDITION</span></div>
            <div class="labSoundGrid">${Object.keys(WEAPON_AUDIO).map((kind, index) => `<button type="button" data-sound="${kind}"><small>${String(index + 1).padStart(2, '0')}</small><span>${kind.replaceAll('_', ' ').toUpperCase()}</span><b aria-hidden="true">▷</b></button>`).join('')}</div>
            <p class="labHint">Sound previews follow the game's SFX switch. If silent, enable SFX in the pause menu.</p>
          </section>
          <section class="labPage" id="labPage-tuning" role="tabpanel" aria-labelledby="labTab-tuning" hidden>
            <div class="labSectionHead"><div><span class="labEyebrow">LIVE / VALIDATED / SESSION ISOLATED</span><h3>DEVELOPER TUNING</h3></div><button type="button" data-action="tuningReset" class="labDanger" title="Reset tuning, colors, simulation speed, input, debug and pilot overrides. Keep the build and workspace.">RESET ALL</button></div>
            <label class="labSearch labTuningSearch"><span class="labVisuallyHidden">Search tuning parameters</span><input id="labTuningSearch" type="search" placeholder="SEARCH PARAMETER, SYSTEM OR DESCRIPTION…" autocomplete="off"></label>
            <div class="labPresetManager"><input id="labPresetName" maxlength="48" placeholder="PRESET NAME" aria-label="Tuning preset name"><button type="button" data-action="saveTuning">SAVE</button><select id="labTuningPreset" aria-label="Saved tuning presets"><option value="">SAVED PRESETS</option></select><button type="button" data-action="loadTuning">LOAD</button><button type="button" data-action="deleteTuning" class="labDanger">DELETE</button></div>
            <div id="labTuningCategories" class="labTuningCategories"></div>
            <div class="labSectionHead labSubhead"><h3>PORTABLE CONFIGURATION</h3><span>JSON / REVIEW BEFORE COMMIT</span></div>
            <textarea id="labTuningTransfer" class="labTransfer" spellcheck="false" placeholder="Exported tuning JSON or import payload…" aria-label="Tuning import export data"></textarea>
            <div class="labActionGrid"><button type="button" data-action="exportTuning">EXPORT JSON</button><button type="button" data-action="importTuning">IMPORT JSON</button><button type="button" data-action="reviewTuning" class="labPrimary">APPLY TO GAME DEFAULTS / REVIEW</button><button type="button" data-action="copyTuning">COPY TEXT</button></div>
            <p class="labHint">APPLY TO GAME DEFAULTS generates a source-owner and code review artifact. It never edits normal game configuration or player saves.</p>
          </section>
          <section class="labPage" id="labPage-debug" role="tabpanel" aria-labelledby="labTab-debug" hidden>
            <div class="labSectionHead"><div><span class="labEyebrow">RENDER-ONLY OVERLAYS / NO COLLISION SIDE EFFECTS</span><h3>DEBUG VISUALIZATION</h3></div><span class="labPill">BOUNDED POOLS</span></div>
            <div class="labToggleGrid">${[
              ['hitboxes','HITBOXES','Player and target collision volumes.'],['projectiles','PROJECTILES','Projectile collision volumes.'],
              ['targeting','TARGETING PATHS','Lock ray and projectile velocity vectors.'],['ranges','PICKUP RANGE','Live player scrap-attraction radius.'],
              ['spawns','SPAWN POINTS','Enemy formation destination markers.'],['bounds','ARENA BOUNDS','Playable movement boundary.'],
              ['ai','AI STATE','Enemy state color and formation path.'],
            ].map(([id,label,desc]) => `<label class="labToggle"><input type="checkbox" data-setting="${id}"><span class="labSwitch" aria-hidden="true"></span><span><strong>${label}</strong><small>${desc}</small></span></label>`).join('')}</div>
            <div class="labSectionHead labSubhead"><h3>TEST ACTIONS</h3><span>DETERMINISTIC / REVERSIBLE</span></div>
            <div class="labActionGrid"><button type="button" data-action="forceAttack">FORCE ENEMY ATTACKS</button><button type="button" data-action="clearProjectiles">CLEAR PROJECTILES</button><button type="button" data-action="destroyEnemies">DESTROY ALL ENEMIES</button><button type="button" data-action="restore">RESTORE PLAYER</button><button type="button" data-action="bullets">TRIGGER BULLET FAN</button><button type="button" data-action="fx">TRIGGER EXPLOSION</button></div>
            <p class="labHint">These overlays use render-only geometry. Use Combat, Performance and Flight for live metrics.</p>
          </section>
        </div>
      </div>
      <footer class="labFooter"><button data-tool="undo" title="Undo developer change">↶</button><button data-tool="redo" title="Redo developer change">↷</button>
        <p id="labStatus" role="status" aria-live="polite"></p>
        <button id="labExit" class="labDanger">Exit lab</button><button id="labFly" title="Hide workspace · F2">Hide</button></footer>`;
    this.root.append(this.dialog);

    this.badge = document.createElement('button');
    this.badge.id = 'testingGroundsBadge';
    this.badge.className = 'labBadge';
    this.badge.hidden = true;
    this.badge.innerHTML = '<span class="labLiveDot"></span><strong>TEST LAB</strong><span class="labMode"></span><span class="labBadgeGod">GOD MODE</span><kbd>F2</kbd>';
    this.badge.addEventListener('click', () => this.open());
    this.root.append(this.badge);

    for (const id of ['pilot','arena']) {
      const button = document.createElement('button');
      button.className = 'crEntrance';
      button.innerHTML = '<span><strong>THE CRUCIBLE</strong><small>OPEN SPACE COMBAT ARENA</small></span><b>↗</b>';
      button.addEventListener('click', () => this.testing.enterCrucible());
      this.root.querySelector('#labPage-'+id).prepend(button);
    }
    this._buildAugments();
    this._buildUltra();
    this._buildTuning();
    this.tools = new WorkspaceControls(this);
    this.refreshLayout();
    this._wire();
    this.testing.onChange = key => this.renderState(key);
    this.renderState();
  }

  refreshLayout() { this.tools?.refreshLayout(); }

  _addEntrances() {
    this.globeTarget = document.createElement('button');
    this.globeTarget.type = 'button';
    this.globeTarget.id = 'labGlobeUnlock';
    this.globeTarget.setAttribute('aria-label', 'Mysterious rift skull');
    const armSecret = event => {
      if (this.unlocked && this.testing.game.ultraUltimate.authorized) return;
      const game = this.testing.game;
      // Pointer clicks must land on the actual moving insignia. A keyboard
      // click (detail=0) remains available, but focus alone never arms it.
      const onSkull = event.detail === 0 || game.worldShowcase.isPointerOverSkull(
        event.clientX, event.clientY, game.camera, game.renderer.domElement.getBoundingClientRect());
      this.secretArmed = onSkull;
      this.secretBuffer = '';
      if (onSkull) this.globeTarget.setAttribute('aria-description', 'The skull is listening. Enter the hidden access word.');
      else this.globeTarget.removeAttribute('aria-description');
    };
    this.globeTarget.addEventListener('click', armSecret);
    document.getElementById('titleScreen').append(this.globeTarget);

    this.titleEntry = document.createElement('button');
    this.titleEntry.type = 'button';
    this.titleEntry.id = 'testingGroundsBtn';
    this.titleEntry.className = 'labTitleEntry';
    this.titleEntry.innerHTML = '<span aria-hidden="true">[+]</span> TESTING GROUNDS <kbd>F2</kbd>';
    this.titleEntry.addEventListener('click', () => this.open());
    document.getElementById('titleScreen').append(this.titleEntry);
    this.pauseEntry = document.createElement('button');
    this.pauseEntry.id = 'testingGroundsPauseBtn';
    this.pauseEntry.className = 'btnGhost labPauseEntry';
    this.pauseEntry.textContent = 'ENTER TESTING GROUNDS / F2';
    this.pauseEntry.addEventListener('click', () => this.open());
    document.getElementById('quitBtn').before(this.pauseEntry);
    this._setUnlocked(this.unlocked, { quiet: true });
  }

  _setUnlocked(unlocked, { quiet = false } = {}) {
    this.unlocked = Boolean(unlocked);
    this.titleEntry?.classList.toggle('hidden', !this.unlocked);
    this.pauseEntry?.classList.toggle('hidden', !this.unlocked);
    this.globeTarget?.classList.toggle('labUnlocked', this.unlocked);
    if (this.unlocked) this.prepare();
    if (this.unlocked && !quiet) {
      this.testing.game.hud.toast('BRIMBY SIGNAL ACCEPTED', 'TESTING GROUNDS + ULTRA / THIS SOLO', '#27f5da', { duration: 4.2, category: 'instruction' });
    }
  }

  _flashBrimbySignal() {
    const title = document.getElementById('titleScreen');
    const colors = [0x00ffe0, 0xff2ed2, 0xa52aff];
    const started = performance.now();
    const paint = () => {
      const index = Math.floor((performance.now() - started) / 100) % colors.length;
      const color = colors[index];
      title.style.setProperty('--brimby-glow', `#${color.toString(16).padStart(6, '0')}`);
    };
    title.classList.add('brimbySignalActive');
    paint();
    const interval = setInterval(paint, 100);
    // Wall-clock timing keeps the two-second burst independent of game speed,
    // pausing or opening the lab. The unlock itself still lasts this session.
    setTimeout(() => {
      clearInterval(interval);
      title.classList.remove('brimbySignalActive');
      title.style.removeProperty('--brimby-glow');
    }, 2000);
  }

  _buildAugments() {
    this.augmentRows = new Map();
    const list = this.dialog.querySelector('#labAugmentList');
    for (const [id, up] of Object.entries(UPGRADES)) {
      const row = document.createElement('article');
      row.className = 'labAugment';
      row.style.setProperty('--augment-color', up.color);
      row.dataset.augment = id;
      // All content is from the checked-in augment catalogue, never user HTML.
      row.innerHTML = `<div class="labAugmentIcon" aria-hidden="true">${up.icon.replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</div><div class="labAugmentCopy"><small>${up.category} / ${up.rarity || 'STANDARD'}</small><h4>${up.name}</h4><p>${up.desc}</p><span>${up.stack}</span></div><div class="labRank"><button type="button" data-rank-step="-1" aria-label="Remove one ${up.name} stack">−</button><label><span class="labVisuallyHidden">${up.name} rank</span><input type="number" min="0" max="50" step="1" value="0" data-rank-input="${id}" inputmode="numeric"></label><button type="button" data-rank-step="1" aria-label="Add one ${up.name} stack">+</button><small>STACKS</small></div>`;
      row.querySelector('.labRank small').innerHTML = '<button data-toggle-rank title="Enable or disable this effect">ON</button>';
      this.augmentRows.set(id, row);
      list.append(row);
    }
  }

  _buildTuning(ultraOnly = false) {
    const host = this.dialog.querySelector('#labTuningCategories');
    this.tuningRows ||= new Map();
    for (const [category, label, description] of TUNING_CATEGORIES) {
      const ultraCategory = category.startsWith('ultra');
      if (ultraOnly && !ultraCategory) continue;
      if (this.dialog.querySelector(`[data-tuning-category="${category}"]`)) continue;
      if (ultraCategory && !this.testing.game.ultraUltimate?.authorized) continue;
      const details = document.createElement('details');
      details.className = 'labTuningCategory'; details.dataset.tuningCategory = category; details.open = true;
      details.innerHTML = `<summary><span><strong>${label}</strong><small>${description}</small></span><button type="button" data-reset-category="${category}">RESET CATEGORY</button></summary><div class="labTuningGrid"></div>`;
      const grid = details.querySelector('.labTuningGrid');
      for (const item of TUNING_SCHEMA.filter(entry => entry.category === category)) {
        if (item.key === ULTRA_TUNING_KEYS.showRadius || item.key === ULTRA_TUNING_KEYS.reducedFlashing) continue;
        const row = tuningRow(item,true);
        row.dataset.search = `${item.label} ${item.description} ${label}`.toLowerCase();
        grid.append(row); this.tuningRows.set(item.key, row);
      }
      (ultraCategory ? this.dialog.querySelector('#labUltraTuning') : host).append(details);
    }
  }

  _buildUltra() {
    if (!this.testing.game.ultraUltimate?.authorized || this.dialog.querySelector('#labTab-ultra')) return;
    const tab = document.createElement('button');
    tab.type = 'button'; tab.className = 'labTab'; tab.id = 'labTab-ultra';
    tab.dataset.tab = 'ultra'; tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'labPage-ultra'); tab.setAttribute('aria-selected', 'false');
    tab.innerHTML = '<small>07</small><strong>ULTRA</strong><span>Black Armor + God Haki</span>';
    this.dialog.querySelector('.labNav').append(tab);
    const page = document.createElement('section');
    page.className = 'labPage'; page.id = 'labPage-ultra'; page.hidden = true;
    page.setAttribute('role', 'tabpanel'); page.setAttribute('aria-labelledby', 'labTab-ultra');
    page.innerHTML = `<div class="labSectionHead"><div><span class="labEyebrow">BRIMBY SIGNAL / SESSION ACCESS</span><h3>ULTRA-ULTIMATE</h3></div><span class="labPill">KEY 2 / TOGGLE</span></div>
      <p class="labHint">BLACK ARMOR + GOD HAKI stays active until you press 2 again. Cooldown starts when it ends. Normal Black Armor remains on key 1.</p>
      <output id="labUltraStatus" class="labUltraStatus">READY</output>
      <div class="labActionGrid labUltraControls"><button type="button" data-action="ultraActivate" class="labPrimary">ACTIVATE</button><button type="button" data-action="ultraCancel">CANCEL + START COOLDOWN</button><button type="button" data-action="ultraReset">RESET COOLDOWN</button></div>
      <div class="labToggleGrid labUltraControls">${[
        ['showRadius', 'DAMAGE-RADIUS GIZMO', 'Show the true spherical damage range. Decorative lightning may extend beyond it.'],
        ['reducedFlashing', 'REDUCED FLASHING', 'Keep the rainbow aura and black lightning with gentler pulse and impact effects.'],
      ].map(([key, label, description]) => `<label class="labToggle"><input type="checkbox" data-ultra-setting="${ULTRA_TUNING_KEYS[key]}"><span class="labSwitch" aria-hidden="true"></span><span><strong>${label}</strong><small>${description}</small></span></label>`).join('')}</div>
      <div id="labUltraTuning" class="labTuningCategories"></div>`;
    this.dialog.querySelector('.labPages').append(page);
  }

  _wire() {
    const $ = selector => this.root.querySelector(selector);
    $('#labFly').addEventListener('click', () => this.close());
    $('#labExit').addEventListener('click', () => this.testing.exit());
    this.root.addEventListener('click', event => {
      const row = event.target.closest('[data-augment]');
      if (row) {
        const step = event.target.closest('[data-rank-step]');
        const id = row.dataset.augment;
        if (step) this.testing.setAugmentRank(id,Number(row.querySelector('input').value) + Number(step.dataset.rankStep));
        if (event.target.closest('[data-toggle-rank]')) this.testing.experiments.toggle(id);
      }
      const tab = event.target.closest('[data-tab]');
      if (tab) this.selectTab(tab.dataset.tab);
      const ship = event.target.closest('[data-lab-ship]');
      if (ship) this.run(() => this.testing.setShip(ship.dataset.labShip), 'HULL SWAPPED. YOUR BUILD IS READY.');
      const preset = event.target.closest('[data-preset]');
      if (preset) this.run(() => this.testing.applyPreset(preset.dataset.preset), 'BUILD PRESET APPLIED.');
      const sound = event.target.closest('[data-sound]');
      if (sound) this.run(() => this.testing.playWeaponSound(sound.dataset.sound), `AUDITION / ${sound.dataset.sound.toUpperCase()}`);
      const action = event.target.closest('[data-action]')?.dataset.action;
      if (action) this._action(action);
      const resetCategory = event.target.closest('[data-reset-category]')?.dataset.resetCategory;
      if (resetCategory) { event.preventDefault(); this.run(() => this.testing.resetTuning(resetCategory), `${resetCategory.toUpperCase()} TUNING RESET.`); }
      const resetTuning = event.target.closest('[data-reset-tuning]')?.dataset.resetTuning;
      if (resetTuning) this.run(() => this.testing.setTuning(resetTuning, TUNING_SCHEMA.find(item => item.key === resetTuning).default), `${resetTuning} RESET.`);
    });
    this.root.addEventListener('change', event => {
      const input = event.target;
      if (input.dataset.rankInput) {
        this.testing.setAugmentRank(input.dataset.rankInput, Number(input.value));
        input.value = this.testing.game.upgrades.rank(input.dataset.rankInput);
      }
      if (input.matches('[data-ultra-setting]') && this.testing.game.ultraUltimate.authorized)
        this.run(() => this.testing.setTuning(input.dataset.ultraSetting, Number(input.checked)));
    });
    $('#labBloom').addEventListener('input', event => this.testing.setBloom(Number(event.target.value)));
    $('#labAugmentSearch').addEventListener('input', event => { this.search = event.target.value.toLowerCase().trim(); this._filterAugments(); });
    $('#labAugmentRarity').addEventListener('change', event => { this.rarity = event.target.value; this._filterAugments(); });
    $('#labAugmentCategory').addEventListener('change', event => { this.category = event.target.value; this._filterAugments(); });
    $('#labTuningSearch').addEventListener('input', event => this._filterTuning(event.target.value));
  }

  _wireAccess() {
    const $ = selector => this.root.querySelector(selector);
    this._keyDown = event => {
      if (this.testing.game.arena) return;
      if (document.querySelector('dialog:modal')) return;
      const editing = event.target?.matches?.('input,select,textarea,[contenteditable="true"]') ?? false;
      if (this.secretArmed && !editing && !event.metaKey && !event.ctrlKey && !event.altKey && event.key?.length === 1) {
        this.secretBuffer = `${this.secretBuffer}${event.key.toLowerCase()}`.slice(-6);
        if (this.secretBuffer === 'brimby') {
          this.secretArmed = false;
          this.testing.game.audio.play('brimby_signal');
          this.testing.game.ultraUltimate.unlockFromBrimbySignal();
          this._flashBrimbySignal();
          if (this.tools) {
            this._buildUltra();
            this._buildTuning(true);
            this.refreshLayout();
          }
          this.testing.game.hud._updateUltraArmor();
          this._setUnlocked(true);
        }
      }
      this.tools?.shortcut(event);
      if (!this.dialog.open || !event.target.closest?.('.labNav')) return;
      if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(event.key)) {
        event.preventDefault(); event.stopImmediatePropagation();
        const tabs = [...this.dialog.querySelectorAll('[data-tab]:not([hidden])')].map(tab => tab.dataset.tab);
        const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
          : (tabs.indexOf(this.activeTab) + (['ArrowRight','ArrowDown'].includes(event.key) ? 1 : -1) + tabs.length) % tabs.length;
        this.selectTab(tabs[index]); $(`#labTab-${tabs[index]}`).focus();
      }
    };
    window.addEventListener('keydown', this._keyDown, true);
  }

  _filterTuning(value = '') {
    const search = String(value).trim().toLowerCase();
    for (const row of this.tuningRows.values()) {
      if (row.closest('#labTuningCategories')) row.hidden = search && !row.dataset.search.includes(search);
    }
    this.root.querySelectorAll('#labTuningCategories [data-tuning-category]').forEach(category => {
      const any = [...category.querySelectorAll('[data-tuning-row]')].some(row => !row.hidden);
      category.hidden = !any;
      if (search && any) category.open = true;
    });
  }

  _action(action) {
    const value = id => this.root.querySelector(`#${id}`).value;
    const t = this.testing;
    if (t.session) return;
    const actions = {
      ultraActivate: [() => t.game.ultraUltimate?.authorized && t.game.ultraUltimate.activate(), 'ULTRA-ULTIMATE ACTIVE.'],
      ultraCancel: [() => t.game.ultraUltimate?.authorized && t.game.ultraUltimate.cancel({ cooldown: true }), 'ULTRA-ULTIMATE ENDED. COOLDOWN STARTED.'],
      ultraReset: [() => t.game.ultraUltimate?.authorized && t.game.ultraUltimate.resetCooldown(), 'ULTRA-ULTIMATE COOLDOWN RESET.'],
      identity: [() => t.game.pilotIdentity?.open(), 'TEST IDENTITY / NEVER SAVED.'],
      victory: [() => t.previewEnding(true), 'VICTORY PREVIEW / NO PROGRESS SAVED.'],
      defeat: [() => t.previewEnding(false), 'DEATH PREVIEW / NO PROGRESS SAVED.'],
      restore: [() => t.restorePlayer(), 'HULL, SHIELD AND BOOST RESTORED.'],
      damage: [() => t.damagePlayer(40), 'APPLIED 40 TEST DAMAGE.'],
      shield: [() => t.breakShield(), 'SHIELD BROKEN.'],
      dodge: [() => t.triggerDodge(), 'PERFECT-DODGE EFFECTS TRIGGERED.'],
      xp: [() => t.setXPLevel(Number(value('labXPLevel'))), `PLAYER LEVEL ${value('labXPLevel')} APPLIED.`],
      scene: [() => t.loadScene(value('labScene')), 'SCENE LOADED.'],
      intro: [() => {
        const id = value('labScene');
        if (!['tower1', 'tower2', 'tower3', 'inhibitor', 'boss'].includes(id)) return false;
        t.loadScene(id, { introOnly: true });
      }, 'HOSTILE SIGNAL ACQUIRED.'],
      phase: [() => t.setBossPhase(Number(value('labBossPhase'))), `ADMIRAL PHASE ${value('labBossPhase')} READY.`],
      enemy: [() => t.spawnEnemy(value('labEnemyType'), Number(value('labEnemyCount'))), 'ENEMY SHIPS DEPLOYED.'],
      dummies: [() => t.spawnDummies(), 'TARGET DUMMIES READY. WATCH DAMAGE + DPS IN THE READOUT.'],
      bullets: [() => t.spawnBulletPattern(), 'HOSTILE FAN READY.'],
      scrap: [() => t.spawnScrap(), 'SCRAP CACHE DROPPED.'],
      testWallet: [() => t.creditTestScrap(), '5,000 TEST SCRAP ADDED. NEVER BANKED.'],
      clear: [() => t.clearArena(), 'RANGE CLEARED. YOUR BUILD IS KEPT.'],
      clearProjectiles: [() => t.clearProjectiles(), 'ALL PROJECTILES CLEARED.'],
      destroyEnemies: [() => t.destroyEnemies(), 'ALL ACTIVE ENEMIES DESTROYED.'],
      forceAttack: [() => t.forceEnemyAttack(), 'ENEMY ATTACK TIMERS RELEASED.'],
      heat: [() => t.setHeat(Number(value('labHeat'))), `RIFT HEAT SET TO ${value('labHeat')}.`],
      bloomReset: [() => t.setBloom(null), 'BLOOM FOLLOWS THE SCENE AGAIN.'],
      fx: [() => t.burstFX(), 'VOXEL BURST READY.'],
      blackArmor: [() => t.activateBlackArmor(), 'BLACK ARMOR ACTIVE.'],
      blackArmorReset: [() => t.resetBlackArmor(), 'BLACK ARMOR AND COOLDOWN RESET.'],
      tuningReset: [() => t.resetSettings(), 'Tuning and overrides reset · Build kept'],
      saveTuning: [() => t.saveTuningPreset(value('labPresetName')), 'TUNING PRESET SAVED EXPLICITLY.'],
      loadTuning: [() => t.loadTuningPreset(value('labTuningPreset')), 'TUNING PRESET LOADED.'],
      deleteTuning: [() => t.deleteTuningPreset(value('labTuningPreset')), 'TUNING PRESET DELETED.'],
      exportTuning: [() => { const text = t.exportTuning(); this.root.querySelector('#labTuningTransfer').value = text; this._downloadText(text, 'rift-pirates-tuning.json'); }, 'TUNING JSON EXPORTED.'],
      importTuning: [() => t.importTuning(this.root.querySelector('#labTuningTransfer').value), 'TUNING JSON IMPORTED AND APPLIED LIVE.'],
      reviewTuning: [() => { this.root.querySelector('#labTuningTransfer').value = t.productionReview(); }, 'DEFAULTS REVIEW GENERATED. NORMAL GAME CONFIGURATION IS UNCHANGED.'],
      copyTuning: [() => { const area = this.root.querySelector('#labTuningTransfer'); area.select(); navigator.clipboard?.writeText(area.value); }, 'CONFIGURATION TEXT COPIED.'],
    };
    if (actions[action]) this.run(...actions[action]);
  }

  _downloadText(text, filename) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  status(message) {
    this.lastMessage = message;
    this.root.querySelector('#labStatus').textContent = message;
  }

  run(action, message) {
    try {
      const result = action();
      this.status(result === false ? 'Action unavailable here.' : message || 'Updated');
    } catch (error) {
      this.status('Action failed · '+error.message);
    }
    this.renderState();
  }

  open() {
    if (!this.unlocked) return false;
    this.testing.game.hangar?.close();
    this.testing.clean = this.windows.hidden = this.windows.clickThrough = false;
    if (!this.testing.developer) this.testing.enter();
    this.testing.setPanelOpen(true);
    return true;
  }

  close() {
    this.tools.releaseFocus();
    this.testing.setPanelOpen(false);
  }

  selectTab(id) {
    if (!this.dialog.querySelector(`[data-tab="${id}"]:not([hidden])`)) return;
    this.activeTab = this.windows.state.tab = id;
    this.dialog.querySelectorAll('[data-tab]').forEach(tab => {
      const selected = tab.dataset.tab === id;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && this.dialog.open) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    this.dialog.querySelectorAll('.labPage').forEach(page => { page.hidden = page.id !== 'labPage-'+id; });
    this.dialog.querySelector('.labPages').scrollTop = 0;
    this.dialog.querySelector('#labSection').value = id;
    this.windows.saveSoon();
    this.tools?.sample();
  }

  _filterAugments() {
    let visible = 0;
    for (const [id, row] of this.augmentRows) {
      const up = UPGRADES[id];
      const matches = (this.category === 'ALL' || up.category === this.category)
        && (this.rarity === 'ALL' || (up.rarity || 'STANDARD') === this.rarity)
        && `${up.name} ${up.desc} ${up.stack}`.toLowerCase().includes(this.search);
      row.hidden = !matches;
      if (matches) visible++;
    }
    this.root.querySelector('#labNoAugments').hidden = visible > 0;
  }

  ultra() {
    const ultra = this.testing.game.ultraUltimate;
    const ultraStatus = this.root.querySelector('#labUltraStatus');
    if (ultraStatus && ultra?.authorized) {
      const values = ultra.tuning();
      const radius = ultra.radius ?? values.fieldRadius;
      const dps = ultra.areaDps ?? ultra.dps ?? values.areaDps;
      const status = ultra.active ? `ACTIVE ${Math.floor(ultra.elapsed || 0)}S / PRESS 2 TO END`
        : ultra.cooldown > 0 ? `RECHARGING / ${ultra.cooldown.toFixed(1)}S` : 'READY / PRESS 2';
      ultraStatus.textContent = `${status} · RANGE ${Number(radius || 0).toFixed(1)} · ${fmt(dps)} AREA DPS`;
      const activate = this.root.querySelector('[data-action="ultraActivate"]');
      activate.disabled = !!ultra.active || ultra.cooldown > 0;
      activate.textContent = ultra.active ? 'ACTIVE' : ultra.cooldown > 0 ? 'RECHARGING' : 'ACTIVATE';
      this.root.querySelector('[data-action="ultraCancel"]').disabled = !ultra.active;
    }
  }

  renderState(key = '') {
    const t = this.testing, w = this.windows;
    if (key.startsWith('tuning:')) {
      this.tools.renderValue(key.slice(7));
      this.root.querySelector('[data-tool=undo]').disabled = !t.experiments.undo.length;
      this.root.querySelector('[data-tool=redo]').disabled = !t.experiments.redo.length;
      return;
    }
    if (key === 'camera') return this.tools.camera();
    if (key === 'bloom' || key === 'colors') {
      this.root.querySelector('[data-tool=undo]').disabled = !t.experiments.undo.length;
      this.root.querySelector('[data-tool=redo]').disabled = !t.experiments.redo.length;
      if (key === 'colors') return this.tools.colors();
      this.root.querySelector('#labBloomValue').textContent = t.settings.bloom == null ? 'SCENE DEFAULT' : t.settings.bloom.toFixed(2)+'× GLOW';
      return;
    }
    if (key === 'selection' || key === 'resource' || key === 'step') return this.tools.sample();
    if (key === 'setting:timeScale') return this.tools.speed();
    if (key === 'visibility' && t.game.running && !t.game._terminalOutcome) {
      w.state.visible = t.panelOpen;
      w.saveSoon();
    }
    if (!t.developer) {
      w.hidden = w.clickThrough = false;
      this.tools.rebinding = null;
      this.tools.releaseFocus();
      this.status('Isolated test run · No progress saved');
    }
    if (!key || key === 'visibility') {
      this.tools.monitor(t.developer);
      w.sync();
      this.tools.tabs();
      this.root.classList.toggle('labOnline',!!t.session);
      if (t.session) this.status('Shared match · Local tools only');
    }
    this.tools.sync();
    if (this.wasOnline !== !!t.session) {
      this.wasOnline = !!t.session;
      this.tools.sessionControls();
    }
    if (!t.developer) return;
    this.badge.querySelector('.labBadgeGod').textContent = t.session ? 'ONLINE' : t.settings.godMode ? 'GOD MODE' : 'DAMAGE ON';
    if (key && !['build','visibility','setting:advanced'].includes(key)) return;
    const state = t.snapshot();
    this.ultra();
    this.root.querySelectorAll('[data-ultra-setting]').forEach(input => { input.checked = !!state.tuning?.[input.dataset.ultraSetting]; });
    this.root.querySelectorAll('[data-lab-ship]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.labShip === state.shipId));
      const image = button.querySelector('img');
      const thumbnail = t.game?.hangar?.thumbnails?.get(button.dataset.labShip);
      if (thumbnail && !image.getAttribute('src')) { image.src = thumbnail; image.hidden = false; }
    });
    let total = 0;
    for (const [id, row] of this.augmentRows) {
      const disabled = t.experiments.disabled[id];
      const rank = state.ranks?.[id] || disabled || 0;
      const toggle = row.querySelector('[data-toggle-rank]');
      toggle.disabled = !rank;
      toggle.textContent = disabled ? 'OFF' : 'ON';
      const input = row.querySelector('input');
      if (document.activeElement !== input) input.value = rank;
      row.classList.toggle('labAugmentOwned', rank > 0 && !disabled);
      row.querySelector('[data-rank-step="-1"]').disabled = rank <= 0;
      row.querySelector('[data-rank-step="1"]').disabled = rank >= 50;
      if (!disabled) total += rank;
    }
    this.root.querySelector('#labBuildCount').textContent = `${total} STACK${total === 1 ? '' : 'S'}`;
    this.root.querySelector('#labXPLevel').value = state.level;
    this.root.querySelector('#labSceneLabel').textContent = SCENES.find(([id]) => id === state.sceneId)?.[1] || 'TEST RANGE';
    if (document.activeElement !== this.root.querySelector('#labScene')) this.root.querySelector('#labScene').value = state.sceneId || 'sandbox';
    const bloom = state.settings?.bloom;
    this.root.querySelector('#labBloomValue').textContent = bloom == null ? 'SCENE DEFAULT' : `${Number(bloom).toFixed(2)}× GLOW`;
    if (bloom != null && document.activeElement !== this.root.querySelector('#labBloom')) this.root.querySelector('#labBloom').value = bloom;
    for (const k of this.tools.rows.keys()) this.tools.renderValue(k);
    this.tools.sample();
    this.tools.refreshSaves();
    const presets = this.root.querySelector('#labTuningPreset');
    const selected = presets.value;
    const names = state.presets || [];
    if ([...presets.options].slice(1).map(option => option.value).join('\n') !== names.join('\n')) {
      presets.replaceChildren(new Option('SAVED PRESETS', ''), ...names.map(name => new Option(name, name)));
      presets.value = names.includes(selected) ? selected : '';
    }
  }
}
