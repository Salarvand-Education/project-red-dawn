import { GROW_TRAY_CYCLE_SECONDS, GROW_TRAY_CAPACITY } from '../gameplay/FieldGrowTray.js';
import { CONDENSER_BOTTLE_SECONDS, CONDENSER_BOTTLE_CAPACITY } from '../gameplay/CondenserWater.js';
import { almostFullGridReading } from './AlmostFullGridReading.js';
import { batteryChargeRate } from './BatteryChargeRate.js';
import { automationGuideRows } from './AutomationGuide.js';
import { batteryChargeLabel } from './GridBatteryStatus.js';
import { stalledStageMetrics } from './StageMetricOutput.js';
import { ITEMS, CONSUMABLE_IDS } from '../player/Inventory.js';
import { OXYGEN_TANKS, tankCapacity } from '../player/OxygenEquipment.js';
import { renderGridPriority } from './GridPriorityPanel.js';
import { describeStageProduction } from './StageProductionRates.js';
import { POD_FOOD_RECOVERY_LIMIT, HUNGER_MODES, RATION_FOOD } from '../player/Hunger.js';
import { authoredRuinRow } from './AuthoredRuinMap.js';
import { surveyWreckRow } from './SurveyWreckMap.js';
import { LOCKER_CAPACITY } from '../gameplay/HabitatLocker.js';
import { GRID_BATTERY } from '../gameplay/GridBattery.js';
import { STRUCTURES, describeStructure } from '../gameplay/Machines.js';
import { HABITAT } from '../gameplay/HabitatLayout.js';
import { STRUCTURE_COSTS, STRUCTURE_ORDER, CRAFT_RECIPES, CRAFT_ORDER } from '../gameplay/Recipes.js';
import { BALANCE, PHASE_RESOURCES, STAGES, MACHINES } from '../gameplay/TerraformBalance.js';
import { DRILL_RETROFITS, RETROFIT_BENCH, projectMachineDefinition } from '../gameplay/MachineRetrofits.js';
import { oxygenRefillUnits } from '../player/OxygenEquipment.js';

const catalogArt = import.meta.glob('./art/*.svg', { eager: true, import: 'default', query: '?url' });
function artImage(kind, variant, alt = '') {
  const image = document.createElement('img');
  image.className = `catalog-${variant}`;
  image.src = catalogArt[`./art/${kind}-${variant}.svg`];
  image.alt = alt;
  image.draggable = false;
  return image;
}

const labels = { pressure: 'Pressure', heat: 'Heat', oxygen: 'Oxygen', water: 'Water', biomass: 'Biomass' };
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
const signed = n => (n >= 0 ? '+' : '') + number.format(n);
const waypointDirections = { N: 'north', NE: 'northeast', E: 'east', SE: 'southeast', S: 'south', SW: 'southwest', W: 'west', NW: 'northwest' };
const el = id => document.getElementById(id);
const nameOf = id => ITEMS[id]?.name ?? id;
const entries = record => Object.entries(record ?? {});
const expeditionReward = reward => entries(reward).map(([id, count]) => `${count} ${nameOf(id)}`).join(' · ');
const POD_FOOD_ADVICE = `recover up to ${POD_FOOD_RECOVERY_LIMIT}% at the landing pod.`;
const LOW_FOOD_ADVICE = `Food is low. Eat a Field Ration or ${POD_FOOD_ADVICE}`;
const EMPTY_FOOD_ADVICE = `Food is low. No Field Rations left. You can ${POD_FOOD_ADVICE}`;
const text = (node, value) => { if (node.textContent !== String(value)) node.textContent = value; };
const node = (tag, content, cls) => {
  const result = document.createElement(tag);
  if (content != null) result.textContent = content;
  if (cls) result.className = cls;
  return result;
};

// Preserve focused/pressed expedition buttons across repeated relay snapshots.
function reconnectRows(container,kind,rows,initial) {
  if(!document.documentElement.classList.contains('rd-coop-on')||initial||container.dataset.crewRows!==kind) {
    container.dataset.crewRows=kind;
    container.replaceChildren(...rows);
    return;
  }
  function update(parent,children) {
    for(const [index,newNode] of children.entries()) {
      const old=parent.childNodes[index];
      const same=old&&old.nodeType===newNode.nodeType&&old.nodeName===newNode.nodeName&&
        (old.nodeType!==1||(old.getAttribute('data-testid')===newNode.getAttribute('data-testid')&&old.namespaceURI===newNode.namespaceURI));
      if(!same){if(old)old.replaceWith(newNode);else parent.append(newNode);continue;}
      if(old.nodeType!==1){if(old.nodeValue!==newNode.nodeValue)old.nodeValue=newNode.nodeValue;continue;}
      for(const {name} of [...old.attributes])if(!newNode.hasAttribute(name))old.removeAttribute(name);
      for(const {name,value} of newNode.attributes)if(old.getAttribute(name)!==value)old.setAttribute(name,value);
      update(old,[...newNode.childNodes]);
    }
    while(parent.childNodes.length>children.length)parent.lastChild.remove();
  }
  update(container,rows);
}

const svgNamespace = 'http://www.w3.org/2000/svg';
function hudIcon(name) {
  const icon = document.createElementNS(svgNamespace, 'svg');
  const use = document.createElementNS(svgNamespace, 'use');
  icon.setAttribute('class', 'hud-icon');
  icon.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', `#icon-${name}`);
  icon.append(use);
  return icon;
}

function structurePower(struct) {
  if (struct.powerProduce) return [`+${struct.powerProduce.toFixed(1)} kW`, 'Adds to grid'];
  if (struct.powerProduceDay) return [`+${struct.powerProduceDay.toFixed(1)} kW`, 'Adds to grid in daylight'];
  if (struct.automationKw) return [`${struct.automationKw.toFixed(1)} kW spare`, 'Uses surplus only'];
  if (struct.powerUse) return [`−${struct.powerUse.toFixed(1)} kW`, 'Draws from grid'];
  return ['0.0 kW', 'No grid load'];
}

const INVENTORY_ICON_PATHS = {
  iron: 'M2 8 6 3h7l5 5-4 7H6Z M2 8h16M6 3l3 5-3 7',
  titanium: 'M3 12 9 2l7 10-7 5Z M9 2v15M3 12h13',
  silicon: 'M4 13 5 5l7-3 4 5-3 10Z M5 5l8 12M5 5l11 2',
  ice: 'M3 5h12v11H3Z M3 5l4-3h12l-4 3M15 16l4-4V2M6 9l5 4',
  cobalt: 'M2 14 6 7l4 3 3-7 5 10-5 4H6Z M10 10l3 7M3 14h14',
  magnesium: 'M2 9 7 4l7 1 4 6-4 5H6Z M5 9l10 2M6 13l5 1',
  silicate: 'M3 15 6 4l6-2 5 5-2 8-5 3Z M6 4l4 14M6 4l11 3',
  brine: 'M10 2c-2 4-6 7-6 11a6 6 0 0 0 12 0c0-4-4-7-6-11Z M6 13l3 2 4-2',
  nutrient: 'M3 5 9 2l8 4v10l-8 2-6-4Z M4 10l5 3 7-4M9 13v5',
  spore: 'M4 13C1 6 10 3 17 3c1 7-5 15-11 13Z M3 18l10-10M8 13V7M9 12l5 1',
  crystal: 'M2 12 6 5l4 4 3-7 5 11-5 5H7Z M6 5v11M13 2v16',
  oxygen_capsule: 'M8 2h4v3l2 2v10l-2 1H8l-2-1V7l2-2Z M6 10h8M8 6h4',
  water_bottle: 'M8 2h4v3l3 3v9l-2 1H7l-2-1V8l3-3Z M5 13l3-2 4 2 3-2',
  field_ration: 'M5 3h10l2 4v8l-2 2H5l-2-2V7Z M8 10h4m-2-2v4',
  sprout_seed: 'M4 14C2 8 8 4 16 4c1 7-5 10-12 10Zm0 3 7-8',
  jetpack: 'M4 5h4v10H4ZM12 5h4v10h-4ZM8 7h4M6 15v3M14 15v3',
};

function inventoryIcon(id, item) {
  const icon = document.createElementNS(svgNamespace, 'svg');
  const path = document.createElementNS(svgNamespace, 'path');
  icon.setAttribute('viewBox', '0 0 20 20');
  icon.setAttribute('class', 'inventory-icon');
  icon.setAttribute('aria-hidden', 'true');
  icon.style.color = item.color;
  path.setAttribute('d', INVENTORY_ICON_PATHS[id] ?? INVENTORY_ICON_PATHS.iron);
  icon.append(path);
  return icon;
}

function checkpointDate(timestamp) {
  const date = Number.isFinite(timestamp) && timestamp > 0 ? new Date(timestamp) : null;
  return date && Number.isFinite(date.getTime()) ? date : null;
}

function renderCheckpointDate(time, date) {
  if (!date) {
    time.removeAttribute('datetime');
    text(time, '');
    return;
  }
  time.dateTime = date.toISOString();
  text(time, date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' }));
}

export class Hud {
  constructor(bus) {
    this.bus = bus;
    this.mode = 'title';
    this.phase = null;
    this.expedition = null;
    this.daylight = 0;
    this.suit = null;
    this.power = null;
    this.prompt = null;
    this.toastTimer = 0;
    this.toastFadeTimer = 0;
    this.selectedBuild = 'wind_turbine';
    this.selectedInventory = null;
    this.selectedRecipe = CRAFT_ORDER[0];
    this.heading = null;
    const on = (key, fn) => bus.on(key, fn.bind(this));
    on('terraform:stats', this.updateMission);
    on('expedition:status', this.updateExpedition);
    on('stats:change', this.updateVitals);
    on('power:change', this.updatePower);
    on('toast', this.toast);
    on('player:fuel', ({ fuel, unlocked, lowInFlight, recharging }) => this.updateFuel(fuel, unlocked, lowInFlight, recharging));
    on('time:change', ({ label, daylight }) => {
      this.updateClock(label, daylight);
      this.daylight = daylight;
      if (this.suit) this.updateVitals(this.suit);
      if (this.power) this.updatePower(this.power);
    });
  }

  updateClock(label, daylight) {
    const clock = el('clock');
    if (!this.actions?.canRetainLocalSoloFocus?.() || !Number.isFinite(daylight)) {
      if (clock.childElementCount) clock.textContent = label;
      else text(clock, label);
      return;
    }
    if (!clock.firstElementChild) {
      const full = node('span', null, 'clock-full');
      const short = node('span', null, 'clock-short');
      short.setAttribute('aria-hidden', 'true');
      clock.replaceChildren(full, short);
    }
    const lit = daylight > 0;
    text(clock.firstElementChild, `${label} · ${lit ? 'Daylight' : 'Night'}`);
    text(clock.lastElementChild, `${label.replace(/^Day /, 'D').replace(' · ', ' ')} ${lit ? 'Day' : 'Night'}`);
  }

  connect({ inventory, build, settings, actions }) {
    Object.assign(this, { inventory, build, settings, actions });
    this.syncTouchFieldShortcuts(false);
    if (actions.canRetainLocalSoloFocus?.()) {
      this.fieldPlacementShortcuts = [ ['open-build', 'B'], ['open-pause', 'Escape'], ['touch-reset-view', 'R'] ]
        .map(([id, key]) => [el(id), key]);
      for (const [button, key] of [...this.fieldPlacementShortcuts, [el('open-inventory'), 'I'], [el('open-expeditions'), 'X']]) {
        button.querySelector('kbd')?.setAttribute('aria-hidden', 'true');
        button.setAttribute('aria-keyshortcuts', key);
      }
      el('flashlight-toggle').setAttribute('aria-keyshortcuts', 'L');
      this.fieldPlacementActive = false;
    }
    el('item-catalog').addEventListener('keydown', event => {
      if (this.menu !== 'inventory' || !actions.canRetainLocalSoloFocus?.() || event.defaultPrevented ||
          event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key) ||
          !event.target.matches('button.catalog-row')) return;
      const rows = [...event.currentTarget.querySelectorAll('button.catalog-row:not(:disabled)')];
      const current = rows.indexOf(event.target);
      if (current < 0) return;
      const destination = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 :
        Math.min(rows.length - 1, Math.max(0, current + (event.key === 'ArrowUp' ? -1 : 1)));
      event.preventDefault();
      if (destination !== current) rows[destination].focus();
    });
    this.bus.on('inventory:changed', () => {
      this.updateHotbar();
      if (this.suit?.health < BALANCE.survival.warningBelow.health) this.updateHealthDescription(this.suit);
      if (this.phase) this.updateSurvey();
      if (this.mode === 'menu') this.renderMenu();
    });
    el('landing').addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.repeat ||
          this.mode !== 'title' || el('new-confirm').hidden || !actions.canRetainLocalSoloFocus?.()) return;
      event.preventDefault();
      actions.cancelNew();
    });
    el('build-list').addEventListener('keydown', event => {
      if (this.menu !== 'build' || !actions.canRetainLocalSoloFocus?.() || event.defaultPrevented || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
      const rows = [...event.currentTarget.querySelectorAll('button.catalog-row:not(:disabled)')];
      const current = rows.indexOf(event.target);
      if (current < 0) return;
      const destination = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 :
        Math.min(rows.length - 1, Math.max(0, current + (event.key === 'ArrowUp' ? -1 : 1)));
      event.preventDefault();
      if (destination !== current) rows[destination].focus();
    });
    el('quickbar').addEventListener('keydown', event => {
      // A held Enter must not consume another supply or open Pack after focus moves there.
      if (event.key === 'Enter' && event.repeat && event.target.matches('#hotbar button, #open-inventory') &&
          this.actions.canRetainLocalSoloFocus?.()) event.preventDefault();
    });
    const dismissLoadConfirmation = () => { el('load-confirm').hidden = true; el('load').focus(); };
    for (const [id, fn] of Object.entries({
      deploy: actions.start, 'confirm-new': actions.confirmNew, 'cancel-new': actions.cancelNew,
      continue: actions.continue, 'continue-recovery': actions.recover, 'play-temporary': actions.temporary, 'open-build': () => actions.menu('build'),
      'objective-build': () => {
        this.selectedBuild = 'wind_turbine';
        actions.menu('build');
      },
      'open-inventory': () => actions.menu('inventory'), 'open-expeditions': () => actions.menu('expedition'),
      'open-pause': () => {
        this.restorePauseButtonFocus = document.activeElement === el('open-pause') && actions.canRestorePauseButtonFocus?.();
        actions.menu('pause');
      },
      'close-menu': actions.resume, resume: actions.resume, save: actions.save,
      load: () => {
        if (!actions.armRecoveryLoad()) return;
        for (const id of ['cancel-load', 'confirm-load']) {
          const button = el(id);
          if (actions.canRetainLocalSoloFocus?.()) button.setAttribute('aria-describedby', 'load-copy-warning');
          else button.removeAttribute('aria-describedby');
        }
        el('load-confirm').hidden = false;
        el('cancel-load').focus();
      },
      'confirm-load': () => { if (!el('load-confirm').hidden) actions.load(); }, 'cancel-load': dismissLoadConfirmation,
      place: actions.interact, rotate: actions.rotate, 'cancel-placement': actions.cancel,
      'submit-survey': actions.survey, 'finish-field-job': actions.fieldJob,
      'expedition-live-action': () => this.runLiveExpeditionAction(),
    })) el(id).addEventListener('click', () => { this.bus.emit('ui:click'); fn(); });
    for (const button of document.querySelectorAll('[data-open]')) {
      button.addEventListener('click', () => actions.menu(button.dataset.open));
    }
    el('game-menu').addEventListener('cancel', event => {
      event.preventDefault();
      if (this.menu === 'pause' && !el('load-confirm').hidden && actions.canRetainLocalSoloFocus?.()) dismissLoadConfirmation();
      else actions.resume();
    });
    for (const [id, field] of Object.entries({ 'pointer-lock': 'pointerLock', 'pause-pointer-lock': 'pointerLock', mute: 'mute', 'touch-setting': 'touch', shadows: 'shadows', 'low-resolution': 'lowResolution' })) {
      el(id).addEventListener('change', () => actions.setting(field, el(id).checked));
    }
    this.mountTapMiningPreference();
    if (actions.steadyCameraAvailable) {
      el('steady-camera-setting').hidden = false;
      el('steady-camera').addEventListener('change', () => actions.setting('steadyCamera', el('steady-camera').checked));
      el('steady-camera-use-device').addEventListener('click', () => {
        if (!actions.canRetainLocalSoloFocus?.()) return;
        actions.setting('steadyCamera', null);
        el('steady-camera').focus();
      });
    }
    el('sprint-toggle').addEventListener('change', () => actions.setting('sprintToggle', el('sprint-toggle').checked));
    if (actions.setHunger) this.mountHungerPreference();
    el('guide-topic').addEventListener('change', () => {
      el('guide-topic-go').disabled = !el('guide-topic').value;
    });
    this.guideTopicBack = node('button', 'All topics');
    this.guideTopicBack.type = 'button';
    this.guideTopicBack.id = 'guide-topic-back';
    this.guideTopicBack.addEventListener('click', () => {
      const select = el('guide-topic');
      select.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      select.focus({ preventScroll: true });
      this.guideTopicBack.remove();
    });
    el('guide-topic-jump').addEventListener('submit', event => {
      event.preventDefault();
      if (this.menu !== 'guide' || !this.actions.canRetainLocalSoloFocus?.()) return;
      const heading = this.guideTopicHeadings?.[el('guide-topic').selectedIndex - 1];
      if (!heading || heading.closest('[hidden]')) return;
      heading.tabIndex = -1;
      heading.after(this.guideTopicBack);
      heading.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
      heading.focus({ preventScroll: true });
    });
    if (actions.canRetainLocalSoloFocus?.()) {
      el('rotate').setAttribute('aria-keyshortcuts', 'R');
      el('cancel-placement').setAttribute('aria-keyshortcuts', 'B');
      el('cancel-placement').setAttribute('aria-label', 'Cancel placement');
    }
    this.setSettings(settings);
    if (this.expedition) this.updateExpedition(this.expedition);
  }

  setSettings(settings) {
    el('pointer-lock').checked = el('pause-pointer-lock').checked = settings.pointerLock;
    el('mute').checked = settings.mute;
    el('touch-setting').checked = settings.touch;
    el('shadows').checked = settings.shadows;
    el('low-resolution').checked = settings.lowResolution === true;
    this.tapMiningControl.checked = settings.tapMining === true;
    this.updateTapMiningHelp();
    el('steady-camera').checked = settings.steadyCamera === true;
    const mode = el('steady-camera-device-mode');
    const auto = settings.steadyCameraUsesDevice;
    mode.hidden = auto == null;
    if (auto != null) text(mode, auto ? ' Following device Reduce Motion.' : ' Using a manual override.');
    el('steady-camera-use-device').hidden = auto !== false;
    el('sprint-toggle').checked = settings.sprintToggle === true;
  }

  mountTapMiningPreference() {
    if (this.tapMiningControl) return;
    const label = node('label', null, 'setting');
    label.id = 'tap-mining-setting';
    label.hidden = true;
    const control = node('input');
    control.id = 'tap-mining';
    control.type = 'checkbox';
    const help = node('span', 'Mine one unit per Interact tap. Look away or pause to stop.');
    help.id = 'tap-mining-help';
    help.hidden = true;
    control.setAttribute('aria-describedby', help.id);
    control.addEventListener('change', () => this.actions.setting('tapMining', control.checked));
    label.append(node('span', 'Tap to mine'), control);
    el('pause-actions').querySelector('.game-settings').append(label, help);
    this.tapMiningControl = control;
    const controls = el('pause-actions').querySelector(':scope > .controls-help');
    this.tapMiningHelpText = [...(controls?.childNodes ?? [])]
      .find(child => child.nodeType === Node.TEXT_NODE && child.textContent === ' Interact / hold to mine · ');
  }

  updateTapMiningHelp() {
    if (!this.tapMiningHelpText) return;
    const on = this.tapMiningControl.checked && this.actions.canRetainLocalSoloFocus?.();
    this.tapMiningHelpText.textContent = on ? ' Interact / tap to mine one unit · ' : ' Interact / hold to mine · ';
  }

  setTitleError(message) {
    el('startup-note').hidden = false;
    text(el('startup-error'), message);
    el('deploy').disabled = true;
    el('continue').disabled = true;
    el('continue-recovery').disabled = true;
  }

  setRecoveryTitle(available, primaryExists) {
    el('continue-recovery').hidden = !available;
    el('landing').dataset.hasPrimary = String(primaryExists);
  }

  showSaveNotice(message, temporary = false) {
    text(el('save-notice'), message);
    el('save-notice').hidden = !message;
    el('play-temporary').hidden = !temporary;
  }

  openNewConfirmation(replace, dates = null) {
    this.showSaveNotice('');
    const cancel = el('cancel-new');
    if (replace !== 'preview' && this.actions?.canRetainLocalSoloFocus?.()) {
      cancel.setAttribute('aria-describedby', 'confirm-start-copy');
    } else cancel.removeAttribute('aria-describedby');
    const primaryDate = checkpointDate(dates?.primary);
    const recoveryDate = checkpointDate(dates?.recovery);
    const showDates = replace === true && Boolean(primaryDate && recoveryDate);
    el('replace-copy-dates').hidden = !showDates;
    renderCheckpointDate(el('replace-main-date'), showDates ? primaryDate : null);
    renderCheckpointDate(el('replace-recovery-date'), showDates ? recoveryDate : null);
    if (replace === 'preview') {
      text(el('new-copy-warning'), 'The next save replaces only this local preview expedition. The main save and recovery copy are not changed.');
      text(el('confirm-new'), 'Start preview over');
      el('new-confirm').hidden = false;
      el('cancel-new').focus();
      return;
    }
    text(el('new-copy-warning'), replace
      ? 'Starting over will replace the earlier recovery copy with your current saved expedition. The main slot changes only when the new expedition saves.'
      : 'Your current saved expedition will be kept as a separate recovery copy before the new expedition starts.');
    text(el('confirm-new'), replace ? 'Replace recovery copy and start over' : 'Make recovery copy and start over');
    el('new-confirm').hidden = false;
    el('cancel-new').focus();
  }

  closeNewConfirmation() {
    el('new-confirm').hidden = true;
    el('cancel-new').removeAttribute('aria-describedby');
    el('deploy').focus();
  }

  setRecoverySavedAt(timestamp) {
    const row = el('pause-recovery-save-date');
    const date = checkpointDate(timestamp);
    row.hidden = !date;
    renderCheckpointDate(row.firstElementChild, date);
  }

  invalidateRecoveryLoad(available) {
    const confirmation = el('load-confirm');
    if (confirmation.hidden) return false;
    const moveFocus = confirmation.contains(document.activeElement);
    confirmation.hidden = true;
    if (moveFocus) el(available ? 'load' : 'resume').focus();
    return true;
  }

  setRecoveryMode(active, temporary = false) {
    this.guideSaveMode = temporary ? 'temporary' : active ? 'recovery' : 'primary';
    el('save').disabled = temporary;
    el('recovery-slot-label').hidden = !active;
    text(el('save'), active ? 'Save recovery copy' : 'Save game');
    text(el('load'), active ? 'Load recovery copy' : 'Load game');
    text(el('confirm-load'), active ? 'Load saved recovery copy' : 'Load saved game');
    text(el('load-copy-warning'), active ? 'Replace unsaved recovery progress with the saved recovery copy?' : 'Load saved expedition? This replaces unsaved progress.');
  }

  setPrimarySavedAt(timestamp) {
    const row = el('pause-last-save');
    const date = checkpointDate(timestamp);
    row.hidden = !date;
    renderCheckpointDate(row.firstElementChild, date);
  }

  setRecoveryLoadAvailable(available) {
    const load = el('load');
    const confirmation = el('load-confirm');
    const focused = document.activeElement;
    const moveFocus = !available && (focused === load || confirmation.contains(focused));
    const wasDisabled = load.disabled;
    load.disabled = !available;
    if (!available) confirmation.hidden = true;
    if (moveFocus) el('resume').focus();
    return wasDisabled !== load.disabled;
  }

  setSaved(available) {
    el('continue').hidden = !available;
    el('load').disabled = !available;
    el('pause-no-load').hidden = available || !this.actions.canRetainLocalSoloFocus?.() || !el('recovery-slot-label').hidden || el('save').disabled;
    el('landing').dataset.hasSave = String(available);
  }

  setMode(mode) {
    this.mode = mode;
    const active = mode === 'play';
    const deployed = mode !== 'title';
    el('landing').hidden = deployed;
    if (deployed) el('new-confirm').hidden = true;
    for (const id of ['mission', 'telemetry']) el(id).hidden = !active;
    for (const id of ['crosshair', 'compass', 'quickbar', 'touch-controls', 'hud-brand', 'clock', 'open-pause']) el(id).hidden = !active;
    el('prompt').hidden = !active || !this.prompt;
    el('placement-controls').hidden = !active || !(this.build?.isPlacing || this.actions?.habitatBuilding?.());
    const dialog = el('game-menu');
    const restorePauseButton = active && dialog.open && this.restorePauseButtonFocus;
    if (mode !== 'menu') {
      this.restorePauseButtonFocus = false;
      if (dialog.open) dialog.close();
    }
    document.body.dataset.mode = mode;
    if (restorePauseButton && this.actions?.canRestorePauseButtonFocus?.()) el('open-pause').focus({ preventScroll: true });
  }

  setPrompt(html, readyRations = 0) {
    // Interaction builds this markup only from the checked-in game strings and numeric node state.
    if (html === this.prompt) return;
    this.prompt = html;
    const prompt = el('prompt');
    prompt.hidden = !html || this.mode !== 'play';
    prompt.innerHTML = html || '';
    prompt.toggleAttribute('data-touch-rations', readyRations > 0);
    text(el('touch-ready-rations'), readyRations > 0 ? `${readyRations} ration${readyRations === 1 ? '' : 's'} ready` : '');
  }

  setMiningProgress(value) {
    const progress = el('mine-progress');
    if (progress && progress.value !== value) progress.value = value;
  }

  setTargetState(kind) {
    el('crosshair').dataset.target = kind ?? (this.build?.isPlacing ? 'build' : 'none');
  }

  setStructurePlacementName(name) {
    const place = el('place');
    if (name) {
      place.setAttribute('aria-label', `Place ${name}`);
      place.setAttribute('aria-describedby', 'structure-placement-status');
    } else {
      place.removeAttribute('aria-label');
      place.removeAttribute('aria-describedby');
    }
  }

  syncTouchFieldShortcuts(placing) {
    const available = !placing && Boolean(this.actions?.canRetainLocalSoloFocus?.());
    if (this.touchFieldShortcutsAvailable === available) return;
    this.touchFieldShortcutsAvailable = available;
    for (const [id, key] of [['touch-interact', 'E'], ['touch-deconstruct', 'F']]) {
      const button = el(id);
      if (available) button.setAttribute('aria-keyshortcuts', key);
      else button.removeAttribute('aria-keyshortcuts');
    }
  }

  setPlacement(active, valid = false, canRotate = true) {
    // Placement uses E to confirm rather than interact, and F cannot dismantle.
    this.syncTouchFieldShortcuts(active);
    // During placement B/Escape cancel and R rotates, so they do not act on these field buttons.
    if (this.fieldPlacementShortcuts && this.fieldPlacementActive !== active) {
      this.fieldPlacementActive = active;
      for (const [button, key] of this.fieldPlacementShortcuts) {
        if (active) button.removeAttribute('aria-keyshortcuts');
        else button.setAttribute('aria-keyshortcuts', key);
      }
    }
    el('placement-controls').hidden = this.mode !== 'play' || !active;
    el('place').disabled = !valid;
    el('rotate').hidden = !canRotate;
  }

  toast(message, kind, detail) {
    let body = el('toast');
    if (kind === 'compact-capsule') {
      // The inline notice needs one line between the live suit card and the movement stick.
      // Use the normal status if dense telemetry fills that lane.
      const telemetry = el('telemetry').getBoundingClientRect();
      const stick = el('joystick').getBoundingClientRect();
      const rotated = innerHeight > innerWidth;
      const gap = rotated ? telemetry.left - stick.right : stick.top - telemetry.bottom;
      const capsule = el('capsule-toast');
      delete capsule.dataset.dock;
      if (gap >= 15) body = capsule;
      else {
        // Use the bottom margin only when it clears both controls and the Move label.
        const quickbar = el('quickbar').getBoundingClientRect();
        const actions = el('rd-touch-tools').getBoundingClientRect();
        const safe = Number.parseFloat(getComputedStyle(el('game-ui')).getPropertyValue('--touch-safe-bottom'));
        const moveLabel = getComputedStyle(el('joystick'), '::after');
        const labelSpace = Math.ceil(Number.parseFloat(moveLabel.fontSize) * 1.2 + Number.parseFloat(moveLabel.marginTop));
        const noticeSpace = Math.ceil(Number.parseFloat(getComputedStyle(capsule).lineHeight)) + 3;
        const margin = rotated ? Math.min(stick.left - labelSpace, quickbar.left, actions.left)
          : innerHeight - Math.max(stick.bottom + labelSpace, quickbar.bottom, actions.bottom);
        if (margin - Math.max(1, safe) >= noticeSpace) {
          capsule.dataset.dock = 'bottom';
          body = capsule;
        } else kind = undefined;
      }
    }
    if (this.toastBody && this.toastBody !== body) this.toastBody.hidden = true;
    this.toastBody = body;
    if (kind) body.dataset.kind = kind;
    else delete body.dataset.kind;
    body.toggleAttribute('data-expanded-field-ration', kind === 'full-field-ration' &&
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) >= 22);
    body.toggleAttribute('data-expanded-resume', kind === 'resume' &&
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) >= 22);
    body.toggleAttribute('data-expanded-full-water-bottle', kind === 'full-water-bottle' &&
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) >= 22 &&
      matchMedia('(orientation:landscape) and (440px <= width < 500px) and (max-height:260px), (orientation:portrait) and (440px <= height < 500px) and (max-width:260px)').matches);
    body.toggleAttribute('data-expanded-full-oxygen-capsule', kind === 'full-oxygen-capsule' &&
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) >= 22 &&
      matchMedia('(orientation:landscape) and (440px <= width < 500px) and (max-height:260px), (orientation:portrait) and (440px <= height < 500px) and (max-width:260px)').matches);
    body.toggleAttribute('data-expanded-refund-capacity', kind === 'refund-capacity' &&
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) >= 22);
    // A larger root font needs the short-screen toast to borrow the top HUD band.
    body.toggleAttribute('data-expanded-suit-failure', kind === 'suit-failure' &&
      Number.parseFloat(getComputedStyle(document.documentElement).fontSize) >= 22);
    if (detail) {
      const reason = node('span', detail);
      reason.dataset.testid = 'suit-failure-cause';
      const compact = node('span', 'Back at pod.', 'suit-failure-compact');
      compact.setAttribute('aria-hidden', 'true');
      body.replaceChildren(node('span', message, 'suit-failure-message'), ' ', compact, ' ', reason);
    } else text(body, message);
    if (this.mode === 'menu' && this.menu === 'expedition') this.menuMessage(message);
    body.hidden = false;
    delete body.dataset.fading;
    clearTimeout(this.toastFadeTimer);
    clearTimeout(this.toastTimer);
    this.toastFadeTimer = setTimeout(() => { body.dataset.fading = 'true'; }, 3650);
    this.toastTimer = setTimeout(() => { body.hidden = true; }, 4300);
  }

  updateVitals(data) {
    this.suit = data;
    const capacity = data.oxygenCapacity ?? BALANCE.survival.vitalsMax;
    const localSolo = Boolean(this.actions?.canRetainLocalSoloFocus?.());
    this.meter('hydration', data.hydration, localSolo);
    this.meter('health', data.health, localSolo, localSolo);
    const hydration = el('hydration');
    const hydrating = Boolean(localSolo && data.podHydrationRefilling);
    el('hydration-number').toggleAttribute('data-refilling', hydrating);
    const cutoff = BALANCE.survival.waterRecoveryBelow;
    const lowHydration = localSolo && data.hydration <= BALANCE.survival.regenerateAbove.hydration;
    const lowHelp = lowHydration ? this.inventory?.count('water_bottle') > 0
      ? `Low hydration. Drink a Water Bottle, or refill to ${cutoff}% at the landing pod.`
      : `Low hydration. No Water Bottles left. The landing pod refills hydration to ${cutoff}%.`
      : '';
    const message = hydrating ? `Refilling at the landing pod to ${cutoff}%.` : lowHelp || (localSolo
      ? `Drink a Water Bottle, or refill to ${cutoff}% at the landing pod.` : '');
    if (message) {
      text(el('hydration-help'), message);
      if (!hydration.hasAttribute('aria-describedby')) hydration.setAttribute('aria-describedby', 'hydration-help');
    } else if (hydration.hasAttribute('aria-describedby')) hydration.removeAttribute('aria-describedby');
    const oxygen = el('oxygen');
    const percent = 100 * data.oxygen / capacity;
    const wholeUnits = Math.round(data.oxygen);
    const nearlyFull = localSolo && data.oxygen < capacity &&
      (data.oxygenTankTier ? wholeUnits === capacity : Math.round(percent) === 100);
    if (data.oxygenTankTier) {
      oxygen.value = percent;
      text(el('oxygen-number'), `${nearlyFull ? capacity - 1 : wholeUnits}/${capacity}`);
    } else this.meter('oxygen', percent, nearlyFull);
    const details = nearlyFull ? 'oxygen-capacity-help oxygen-note' : 'oxygen-note';
    if (nearlyFull) text(el('oxygen-capacity-help'), `Nearly full. Capacity: ${capacity} oxygen units.`);
    if (oxygen.getAttribute('aria-describedby') !== details) oxygen.setAttribute('aria-describedby', details);
    const quantity = !nearlyFull && data.oxygenTankTier ? `${wholeUnits} of ${capacity} oxygen units` : '';
    if (quantity) {
      if (oxygen.getAttribute('aria-valuetext') !== quantity) oxygen.setAttribute('aria-valuetext', quantity);
    } else if (oxygen.hasAttribute('aria-valuetext')) oxygen.removeAttribute('aria-valuetext');
    const low = data.oxygen < BALANCE.survival.warningBelow.oxygen;
    oxygen.parentElement.dataset.state = data.inSafeZone ? 'refill' : low ? 'low' : 'normal';
    const sustained=document.documentElement.classList.contains('rd-coop-on')&&this.phase?.oxygenSustained===true;
    const noDrain = sustained || BALANCE.survival.phaseOxygenUse[this.phase?.stage ?? 0] === 0;
    const note = el('oxygen-note');
    note.dataset.tone = sustained ? 'good' : low && !data.inSafeZone ? 'warn' : data.inSafeZone || noDrain ? 'good' : '';
    const noCapsules = low && !data.inSafeZone && !noDrain && this.actions?.canRetainLocalSoloFocus?.() &&
      this.inventory?.count('oxygen_capsule') === 0;
    const safeZoneAdvice = data.oxygen >= capacity && localSolo
      ? 'Oxygen tank full. Safe zone.' : 'Refilling in a safe zone';
    const advice = sustained ? 'Atmosphere sustains oxygen' : data.inSafeZone ? safeZoneAdvice : noDrain ? 'Atmosphere sustains oxygen' : low
      ? (noCapsules ? 'Low oxygen. No capsules left. Return to safety.' : 'Low oxygen. Use a capsule or return to safety.')
      : this.daylight === 0 ? 'Night increases oxygen use' : 'Return to the pod to refill';
    text(note, advice);
    this.updateHunger(data.hunger);
    const recovering = Boolean(localSolo && data.healthRecovering);
    el('health-number').toggleAttribute('data-recovering', recovering);
    this.updateHealthDescription(data);
  }

  updateHealthDescription(data) {
    const health = el('health');
    const localSolo = Boolean(this.actions?.canRetainLocalSoloFocus?.());
    const recovering = Boolean(localSolo && data.healthRecovering);
    if (localSolo) {
      const { oxygen, hydration } = BALANCE.survival.regenerateAbove;
      const lowHealth = data.health < BALANCE.survival.warningBelow.health;
      const ration = lowHealth && this.inventory?.count('field_ration') === 0 ? 'No Field Rations left.' : 'A Field Ration can restore health.';
      const urgency = lowHealth ? 'Health is low. ' : '';
      text(el('health-help'), recovering ? 'Health is recovering over time.'
        : `${urgency}${ration} To recover over time, keep oxygen above ${oxygen} units and hydration above ${hydration}%, and avoid taking damage.`);
      if (!health.hasAttribute('aria-describedby')) health.setAttribute('aria-describedby','health-help');
    } else if (health.hasAttribute('aria-describedby')) health.removeAttribute('aria-describedby');
  }

  updateHunger(status) {
    if (status && !this.hungerMeter) {
      const row=node('div',null,'vital hunger');
      row.dataset.testid='hunger-status';
      const label=node('span','Food');
      const value=node('strong','100%');
      const meter=node('progress');
      meter.max=100;
      meter.setAttribute('aria-label','Food');
      const warning=node('span');
      warning.id='food-low-help';
      warning.hidden=true;
      row.append(label,value,meter,warning);
      el('fuel-row').after(row);
      this.hungerMeter={row,value,meter,warning};
    }
    if (this.hungerMeter) {
      const {row,value,meter,warning}=this.hungerMeter;
      row.hidden=!status;
      if (status) {
        const rounded = Math.round(status.food);
        const shown = status.food < 100 && this.actions?.canRetainLocalSoloFocus?.() ? Math.min(99, rounded) : rounded;
        text(value,status.low ? `Low ${shown}%` : `${shown}%`);
        meter.value=status.food;
        row.dataset.state=status.low ? 'low' : 'normal';
      }
      const describedBy = status?.low && this.actions?.canRetainLocalSoloFocus?.() ? 'food-low-help' : null;
      if (describedBy) text(warning, this.inventory?.count('field_ration') === 0 ? EMPTY_FOOD_ADVICE : LOW_FOOD_ADVICE);
      if (meter.getAttribute('aria-describedby') !== describedBy) {
        if (describedBy) meter.setAttribute('aria-describedby', describedBy);
        else meter.removeAttribute('aria-describedby');
      }
    }
    const selected=this.actions?.hungerMode?.();
    for (const button of this.hungerButtons ?? []) button.setAttribute('aria-pressed',String(button.dataset.hunger===selected));
  }

  mountHungerPreference() {
    const group=node('div');
    group.setAttribute('role','group');
    group.setAttribute('aria-label','Expedition hunger');
    const buttons=node('div',null,'menu-tabs');
    this.hungerButtons=Object.entries(HUNGER_MODES).map(([id,option])=>{
      const button=node('button',option.label);
      button.type='button';
      button.dataset.hunger=id;
      button.dataset.testid=`hunger-mode-${id}`;
      button.setAttribute('aria-pressed',String(id===this.actions.hungerMode()));
      button.addEventListener('click',()=>this.actions.setHunger(id));
      return button;
    });
    buttons.append(...this.hungerButtons);
    const help = node('p','Relaxed drains half as fast as Standard. Empty food costs health; rations and the landing pod help. Saved with this expedition.','controls-help');
    if (this.actions.canRetainLocalSoloFocus?.()) {
      help.id = 'expedition-hunger-help';
      group.setAttribute('aria-describedby', help.id);
    }
    group.append(node('p','Hunger for this expedition','controls-help'),buttons,help);
    el('pause-actions').querySelector('.game-settings').after(group);
  }

  meter(id, value, reserveFull = false, showPositiveFloor = false) {
    const amount = value ?? 0;
    el(id).value = amount;
    const rounded = Math.round(amount);
    const percent = showPositiveFloor && amount > 0 && rounded === 0 ? '<1%'
      : `${reserveFull && amount < 100 ? Math.min(99, rounded) : rounded}%`;
    text(el(`${id}-number`), percent);
  }

  updateFuel(fuel, unlocked, lowInFlight = false, recharging = false) {
    el('fuel-row').hidden = !unlocked;
    const hint = el('touch-jetpack-hint');
    const hideHint = !(unlocked && this.actions?.canRetainLocalSoloFocus?.());
    if (hint.hidden !== hideHint) hint.hidden = hideHint;
    if (unlocked) this.meter('fuel', fuel * 100, this.actions?.canRetainLocalSoloFocus?.());
    const local = unlocked && this.actions?.canRetainLocalSoloFocus?.();
    const warn = Boolean(local && lowInFlight);
    el('fuel-number').toggleAttribute('data-low-in-flight', warn);
    const warning = warn ? 'Low jetpack fuel. Land to refill.' : '';
    const status = el('fuel-flight-status');
    status.toggleAttribute('hidden', !local);
    // Change the live region only on threshold transitions, never on fuel ticks.
    text(status, warning);
    const meter = el('fuel');
    const message = warning || (local ? (recharging ? 'Jetpack fuel is recharging.' : 'Fuel refills while you are on the ground.') : '');
    if (message) {
      text(el('fuel-help'), message);
      if (!meter.hasAttribute('aria-describedby')) meter.setAttribute('aria-describedby', 'fuel-help');
    } else if (meter.hasAttribute('aria-describedby')) meter.removeAttribute('aria-describedby');
  }

  updatePower(power) {
    this.power = power;
    const { produced, consumed, low, factor } = power;
    const local = Boolean(this.actions?.canRetainLocalSoloFocus?.());
    const narrowShortfall = local ? almostFullGridReading(power) : null;
    const availability = narrowShortfall ? 'under 100%' : `${Math.round(factor * 100)}%`;
    const state = low ? 'low' : produced > 0 ? 'online' : 'idle';
    const reading = el('power-number');
    reading.closest('[data-testid=power-status]').dataset.state = state;
    const available = narrowShortfall?.available ?? number.format(produced);
    const demand = narrowShortfall?.demand ?? number.format(consumed);
    text(reading, `${narrowShortfall?.sameRoundedValue ? '≈' : ''}${available} / ${demand} kW`);
    const spoken = el('power-spoken-reading');
    if (local) {
      const kilowatts = formatted => `${formatted} ${formatted === '1' ? 'kilowatt' : 'kilowatts'}`;
      text(spoken, `${narrowShortfall?.sameRoundedValue ? 'About ' : ''}${kilowatts(available)} available, ${kilowatts(demand)} needed.`);
    }
    if (spoken.hidden === local) spoken.hidden = !local;
    if (local && !reading.hasAttribute('aria-hidden')) reading.setAttribute('aria-hidden','true');
    else if (!local && reading.hasAttribute('aria-hidden')) reading.removeAttribute('aria-hidden');
    const note = el('power-note');
    note.dataset.tone = low ? 'warn' : produced > 0 ? 'good' : '';
    const showReserve = !low && produced > 0;
    // In solo, a night warning belongs to a solar array that can actually supply the grid.
    const showSolarNote = this.daylight <= 0 && (!local ||
      (this.build?.stage >= MACHINES.solar_panel.stage && this.build.buildings.some(entry => entry.kind === 'solar_panel')));
    const status = el('power-status-note');
    const solar = el('power-solar');
    const mode = low ? `Shortfall · ${availability} grid output` : showReserve ? 'Supply / demand' : 'No generation';
    text(el('power-mode'), power.priority?.mode === 'priority' ? `Priority · ${availability} grid supply` : mode);
    const { battery } = power;
    const saved = battery ? batteryChargeLabel(battery, this.actions?.canRetainLocalSoloFocus?.()) : null;
    const discharging = battery?.discharging > 0;
    const charging = batteryChargeRate(battery?.charging, this.actions?.canRetainLocalSoloFocus?.());
    const flow = discharging ? (this.actions.canRetainLocalSoloFocus?.()
      ? ` · ${number.format(battery.discharging)}\u00a0kW out` : ` · +${number.format(battery.discharging)}\u00a0kW`)
      : charging ? ` · ${charging}` : '';
    text(status, battery ? `Battery ${saved}${flow}` : showReserve ? `${signed(produced - consumed)} kW reserve` : '');
    status.hidden = status.previousElementSibling.hidden = !showReserve && !battery;
    solar.hidden = solar.previousElementSibling.hidden = !showSolarNote;
  }

  needsFirstTurbine(phase) {
    if (phase?.stage !== 0) return false;
    // On Continue the structures are restored before the first stage-count tick.
    if (this.actions?.canRetainLocalSoloFocus?.()) {
      return !this.build.buildings.some(entry => entry.kind === 'wind_turbine');
    }
    return !(phase.built?.wind_turbine > 0);
  }

  updateMission(phase) {
    const stageChanged = this.phase?.stage !== phase.stage;
    this.phase = phase;
    text(el('stage-index'), `${String(phase.stage + 1).padStart(2, '0')} / ${String(STAGES.length).padStart(2, '0')}`);
    text(el('stage-name'), phase.stageName);
    text(el('next-stage'), phase.nextStage ?? 'Planet complete');
    const meter = el('stage-progress');
    meter.value = phase.nextProgress;
    const soloComplete = !phase.nextStage && Boolean(this.actions?.canRetainLocalSoloFocus?.());
    const meterGroup = el('stage-metric-meter');
    if (meterGroup.hidden !== soloComplete) meterGroup.hidden = soloComplete;
    const metricReadout = el('stage-metric-readout');
    const showMetricReadout = Boolean(phase.nextStage) && !document.documentElement.classList.contains('rd-coop-on');
    if (metricReadout.hidden === showMetricReadout) metricReadout.hidden = !showMetricReadout;
    if (showMetricReadout) {
      const full = phase.nextProgress >= 1;
      const percent = full ? 100 : Math.min(99, Math.floor(phase.nextProgress * 100));
      const operationNeeded = full && phase.expeditionQualified === false && this.actions.canRetainLocalSoloFocus?.();
      text(metricReadout, operationNeeded ? 'Metric targets met. Complete one operation this phase.'
        : full ? 'Metric targets met. Check other stage requirements.' : `Metric progress: ${percent}%`);
      const describedBy = full ? metricReadout.id : null;
      if (meter.getAttribute('aria-describedby') !== describedBy) {
        if (describedBy) meter.setAttribute('aria-describedby', describedBy);
        else meter.removeAttribute('aria-describedby');
      }
    } else if (meter.hasAttribute('aria-describedby')) meter.removeAttribute('aria-describedby');
    const stalled = this.actions.canRetainLocalSoloFocus?.() ? stalledStageMetrics(phase) : [];
    const outputNote = el('stage-output-note');
    if (outputNote.hidden === Boolean(stalled.length)) outputNote.hidden = !stalled.length;
    text(outputNote, stalled.length ? `Not producing: ${stalled.map(id => labels[id] ?? id).join(', ')}.` : '');
    const meterLabel = showMetricReadout ? 'Next-stage metric progress' : 'Next stage progress';
    if (meter.getAttribute('aria-label') !== meterLabel) meter.setAttribute('aria-label', meterLabel);
    const firstBuild = this.needsFirstTurbine(phase);
    const goal = phase.inactive ? `Production paused while idle. Move or act to resume. ${phase.goal}` : phase.goal;
    text(el('objective-title'), firstBuild ? 'Build wind power' : soloComplete ? 'Keep exploring' : 'Next objective');
    text(el('next-objective'), firstBuild && !phase.inactive ? 'Place a Wind Turbine on clear, level ground.' : goal);
    text(el('phase-goal'), goal);
    el('phase-goal').hidden = !firstBuild;
    el('objective-build').hidden = !firstBuild;
    el('pod-tip').hidden = !firstBuild;
    const production = el('stage-production-rates');
    const gains = this.actions?.canRetainLocalSoloFocus?.() ? describeStageProduction(phase) : '';
    if (production.hidden === Boolean(gains)) production.hidden = !gains;
    text(production, gains);
    this.checklist(phase);
    if (stageChanged) {
      const next = phase.stage + 1;
      const unlocked = [
        ...STRUCTURE_ORDER.filter(kind => STRUCTURES[kind].stage === next).map(kind => STRUCTURES[kind].name),
        ...Object.values(PHASE_RESOURCES).filter(resource => resource.stage === next).map(resource => resource.name),
      ];
      const unlocks = el('stage-unlocks');
      unlocks.hidden = unlocked.length === 0;
      text(unlocks, unlocked.length ? `Next unlocks: ${unlocked.join(', ')}` : '');
    }
    const metrics = el('metrics');
    if (!metrics.childElementCount) {
      for (const key of Object.keys(labels)) {
        const row = node('div', null, 'metric');
        row.append(node('span', labels[key]), node('strong', '0'));
        row.dataset.metric = key;
        metrics.append(row);
      }
    }
    for (const metric of metrics.children) {
      const key = metric.dataset.metric;
      text(metric.lastChild, number.format(phase.values[key] ?? 0));
      metric.title = `${phase.rates[key] ?? 0} per second`;
    }
    this.updateSurvey();
    const { logged, total } = phase.fieldAssignments ?? {};
    const localTally = total > 0 && this.actions.canRetainLocalSoloFocus?.();
    const complete = localTally && !phase.fieldJob && logged === total;
    const progress = localTally ? `${logged} / ${total} assignments logged` : null;
    const fieldJob = complete ? { title: 'Field assignments complete', detail: progress, ready: false }
      : localTally && phase.fieldJob ? { ...phase.fieldJob, progress } : phase.fieldJob;
    el('finish-field-job').hidden = Boolean(complete);
    this.updateFieldJob(fieldJob);
  }

  setLocalActionShortcut(button, key, available) {
    const shortcut = available && this.actions?.canRetainLocalSoloFocus?.() ? key : null;
    if (button.getAttribute('aria-keyshortcuts') === shortcut) return;
    if (shortcut) button.setAttribute('aria-keyshortcuts',shortcut);
    else button.removeAttribute('aria-keyshortcuts');
  }

  updateFieldJob(job) {
    const box = el('field-job');
    const button = el('finish-field-job');
    box.hidden = !job;
    this.setLocalActionShortcut(button,'J',job?.ready && !this.phase?.inactive);
    if (!job) return;
    text(el('field-job-title'), job.title);
    const cost = this.actions?.canRetainLocalSoloFocus?.() && job.deposit
      ? entries(job.deposit).map(([key, count]) => `${count} ${nameOf(key)}`).join(' · ') : '';
    const room = job.rewardFull ? `Make room for ${nameOf(job.rewardFull)} before claiming.` : '';
    text(el('field-job-detail'), [cost && `Cost: ${cost}`, job.detail, room, typeof job.progress === 'number'
      ? `${Math.round(job.progress * 100)}% of assignments logged` : job.progress].filter(Boolean).join(' · '));
    const reward = typeof job.reward === 'string' ? job.reward : entries(job.reward).map(([key, count]) => `${count} ${nameOf(key)}`).join(', ');
    el('field-job-reward').hidden = !reward;
    text(el('field-job-reward'), reward ? `Reward: ${reward}` : '');
    button.disabled = !job.ready;
  }

  commissioningDescription(step) {
    if (!this.actions.canRetainLocalSoloFocus?.()) return null;
    return `${Math.floor(step.elapsed ?? 0)} of ${step.seconds} seconds elapsed`;
  }

  // Authoritative requirements and actions come from ExpeditionManager. The HUD formats them only.
  updateExpedition(report) {
    this.expedition = report;
    const enabled = Boolean(report && this.actions?.startExpedition && this.actions?.expeditionAction);
    if (!enabled) el('expedition-progress').removeAttribute('aria-description');
    for (const id of ['expedition-panel', 'open-expeditions', 'expedition-tab']) el(id).hidden = !enabled;
    const live = el('expedition-live-action');
    if (!enabled) {
      if (live.hasAttribute('aria-keyshortcuts')) live.removeAttribute('aria-keyshortcuts');
      return;
    }
    const { current, available, qualifies } = report;
    const empty = this.actions.canRetainLocalSoloFocus?.() ? report.emptyOperationState : null;
    const { step } = current ?? {};
    el('expedition-panel').dataset.idle = String(!step);
    const count = available?.length ?? 0;
    const title = step?.title ?? (empty === 'all-completed' ? 'All stage operations complete' : empty === 'none-authored' ? 'No new operations this stage' :
      qualifies ? 'Stage operation logged' : count ? 'Choose an operation' : 'No operations available');
    text(el('expedition-current'), title);
    const order = el('expedition-step-number');
    text(order, current && Number.isFinite(current.stepIndex) && current.totalSteps ? `${Math.min(current.totalSteps, current.stepIndex + 1)} / ${current.totalSteps}` : '');
    const nextCheck = step?.checks?.find(check => check && typeof check === 'object' && (check.ok ?? check.done ?? check.met) === false)?.label;
    const testTime = step?.running && step.seconds ? `Test: ${Math.floor(step.elapsed ?? 0)} / ${step.seconds} s` : '';
    text(el('expedition-step'), step ? [nextCheck || step.detail, testTime].filter(Boolean).join(' · ') :
      empty ? '' : qualifies ? 'This phase has a completed operation.' : count ? 'Open Expeditions to choose a route.' : 'Check back at the next stage.');
    const waypoint = el('expedition-waypoint');
    const direction = this.expeditionWaypoint(step);
    waypoint.hidden = !direction;
    this.describeExpeditionWaypoint(waypoint, step, direction);
    const progress = el('expedition-progress');
    progress.hidden = !(step?.running && step.seconds > 0 && Number.isFinite(step.progress));
    const description = !progress.hidden ? this.commissioningDescription(step) : null;
    if (progress.getAttribute('aria-description') !== description) {
      if (description) progress.setAttribute('aria-description', description);
      else progress.removeAttribute('aria-description');
    }
    progress.value = step?.progress ?? 0;
    live.hidden = !step?.ready && !step?.rewardFull;
    const hasChoices = Boolean(step?.choices?.length);
    const shortcut = step?.ready && this.actions.canRetainLocalSoloFocus?.() ? (hasChoices ? 'X' : 'C') : null;
    if (live.getAttribute('aria-keyshortcuts') !== shortcut) {
      if (shortcut) live.setAttribute('aria-keyshortcuts',shortcut);
      else live.removeAttribute('aria-keyshortcuts');
    }
    text(live, step?.rewardFull ? 'Check reward space' : hasChoices ? 'Choose action (X)' : `${step?.actionLabel || 'Log step'} (C)`);
    if (this.mode === 'menu' && this.menu === 'expedition') this.renderMenu();
  }

  expeditionWaypoint(step) {
    if (!step) return '';
    const siteName = typeof step.site === 'string' ? step.site : step.site?.title ?? step.site?.name;
    const distance = Number.isFinite(step.distance) ? `${Math.ceil(Math.max(0, step.distance))} m` : '';
    return [siteName, [distance, step.heading].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  }

  describeExpeditionWaypoint(target, step, compact) {
    const bearing = step?.heading;
    const direction = Object.hasOwn(waypointDirections, bearing) ? waypointDirections[bearing] : null;
    if (!this.actions.canRetainLocalSoloFocus?.() || !compact || !direction || !Number.isFinite(step.distance)) {
      if (target.children.length) target.replaceChildren();
      text(target, compact);
      return;
    }
    const site = typeof step.site === 'string' ? step.site : step.site?.title ?? step.site?.name;
    const meters = Math.ceil(Math.max(0, step.distance));
    const readable = [site, `${meters} ${meters === 1 ? 'meter' : 'meters'} ${direction}`].filter(Boolean).join('. ');
    if (target.children.length !== 2) {
      const visual = node('span');
      visual.setAttribute('aria-hidden', 'true');
      target.replaceChildren(visual, node('span', null, 'expedition-waypoint-alt'));
    }
    text(target.firstElementChild, compact);
    text(target.lastElementChild, readable);
  }

  runLiveExpeditionAction() {
    const step = this.expedition?.current?.step;
    if (step?.rewardFull) { this.actions.menu('expedition'); return; }
    if (!step?.ready) return;
    if (step.choices?.length) this.actions.menu('expedition');
    else this.actions.expeditionAction();
  }

  focusExpeditionStep(preventScroll = false) {
    const heading = el('expedition-active-step');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll });
  }

  expeditionRows() {
    const { current, available, completed, earlierUpgrades, completedThisStage, qualifies } = this.expedition ?? {};
    const rows = [];
    const empty = this.actions.canRetainLocalSoloFocus?.() ? this.expedition?.emptyOperationState : null;
    const qualification = node('p', empty === 'all-completed' ? 'All operations this stage are complete.' :
      empty === 'none-authored' ? 'No new operations are assigned for this stage.' :
        qualifies ? 'Stage requirement met. Other operations are optional.' :
          'Complete one operation this phase to qualify for the next stage.', 'expedition-qualification');
    qualification.dataset.testid = 'expedition-qualification';
    qualification.dataset.qualified = String(Boolean(qualifies));
    const multiplier = this.expedition?.acceleration;
    if (this.actions.canRetainLocalSoloFocus?.() && Number.isFinite(multiplier) && multiplier > 1) {
      const bonus = node('span', `Terraforming rate bonus: ${signed((multiplier - 1) * 100)}% this stage. Requirements stay the same.`, 'expedition-rate-bonus');
      bonus.dataset.testid = 'expedition-rate-bonus';
      qualification.append(bonus);
    }
    if (!current) rows.push(qualification);
    const routes = node('div', null, 'expedition-routes');

    if (current) {
      const { step } = current;
      const active = node('div', null, 'expedition-active');
      const row = node('section', null, 'field-card expedition-detail');
      row.dataset.testid = 'expedition-active-detail';
      const stepNumber = Number.isFinite(current.stepIndex) ? `${Math.min(current.totalSteps, current.stepIndex + 1)} of ${current.totalSteps}` : '';
      const heading = node('h3', step?.title ?? current.title);
      heading.id = 'expedition-active-step';
      row.append(node('div', [step?.kind === 'commission' ? 'Commissioning' : 'Active', stepNumber && `Step ${stepNumber}`].filter(Boolean).join(' / '), 'panel-code'), heading);
      if (!step && current.summary) row.append(node('p', current.summary));
      const overview = node('section', null, 'field-card expedition-overview');
      overview.append(node('div', 'Operation plan', 'panel-code'), node('h3', current.title));
      if (current.steps?.length) {
        const plan = node('ol', null, 'expedition-plan');
        plan.dataset.testid = 'expedition-plan';
        if (this.actions.canRetainLocalSoloFocus?.()) plan.classList.add('expedition-plan-completion');
        for (const [index, milestone] of current.steps.entries()) {
          const item = node('li', milestone.title);
          item.dataset.done = String(Boolean(milestone.done));
          if (index === current.stepIndex) item.setAttribute('aria-current', 'step');
          plan.append(item);
        }
        overview.append(plan);
      }
      const reward = expeditionReward(current.reward);
      if (reward) overview.append(node('p', `Operation reward: ${reward}`, 'expedition-waypoint'));
      if (current.perk) overview.append(node('p', `Permanent upgrade: ${current.perk}`, 'expedition-waypoint'));
      if (step) {
        if (step.detail) row.append(node('p', step.detail));
        const direction = this.expeditionWaypoint(step);
        if (direction) {
          const waypoint = node('p', null, 'expedition-waypoint');
          this.describeExpeditionWaypoint(waypoint, step, direction);
          row.append(waypoint);
        }
        if (step.running && step.seconds) {
          const progress = node('progress', null, 'expedition-meter');
          progress.max = step.seconds;
          progress.value = step.elapsed ?? 0;
          progress.setAttribute('aria-label', 'Commissioning test progress');
          const description = this.commissioningDescription(step);
          if (description) progress.setAttribute('aria-description', description);
          row.append(node('p', `Test progress: ${Math.floor(step.elapsed ?? 0)} / ${step.seconds} seconds`, 'expedition-waypoint'), progress);
          if (step.timerBlockers?.length) {
            const needs = [...new Set(step.timerBlockers.map(id => id.startsWith('local-') ? 'site equipment'
              : id === 'power' ? 'grid power' : id === 'darkness' ? 'dusk' : id === 'stock' ? 'supplies' : 'test requirements'))];
            const message = needs.length === 1 && needs[0] === 'dusk' ? 'Test timer paused until dusk.'
              : `Test timer paused. Needed: ${needs.join(', ')}.`;
            const status = node('p', message, 'expedition-waypoint');
            status.dataset.testid = 'expedition-commissioning-hold';
            row.append(status);
          }
        }
        if (step.checks?.length) {
          const checks = node('ul', null, 'expedition-checks');
          checks.dataset.testid = 'expedition-checklist';
          if (this.actions.canRetainLocalSoloFocus?.()) checks.classList.add('expedition-checks-spoken');
          for (const check of step.checks) {
            if (check?.id === 'stock' && step.supplyCounts?.length && this.actions.canRetainLocalSoloFocus?.()) {
              for (const { id, have, need } of step.supplyCounts) {
                const supply = node('li', `${nameOf(id)}: ${have} carried / ${need} needed`);
                supply.dataset.testid = `expedition-supply-${id}`;
                supply.dataset.done = String(have >= need);
                checks.append(supply);
              }
              continue;
            }
            const menuLabel = this.actions.canRetainLocalSoloFocus?.() ? check?.menuLabel : null;
            const label = typeof check === 'string' ? check : menuLabel ?? check.label ?? check.detail ?? check.title ?? '';
            if (!label) continue;
            const item = node('li', label);
            if (typeof check !== 'string') item.dataset.done = String(Boolean(check.done ?? check.met ?? check.ok));
            checks.append(item);
          }
          checks.setAttribute('aria-label', 'Current step checks');
          overview.append(node('div', 'Current checks', 'panel-code expedition-check-label'), checks);
        }
        if (step.checks?.some(check => check?.id === 'stock' && !check.ok) &&
            this.actions.findOperationDeposits && this.actions.canRetainLocalSoloFocus?.()) {
          const locate = node('button', 'Find missing materials');
          locate.type = 'button';
          locate.dataset.testid = 'expedition-find-materials';
          const hint = node('p', null, 'expedition-waypoint');
          hint.setAttribute('role', 'status');
          hint.dataset.testid = 'expedition-material-hint';
          locate.addEventListener('click', () => {
            const rows = this.actions.findOperationDeposits(current.id, current.stepIndex);
            hint.textContent = rows.length ? `${rows.join(' ')} Distances are straight-line estimates.` : 'No deposit hint for this step.';
          });
          const control = node('div', null, 'expedition-choices');
          control.append(locate, hint);
          row.append(control);
        }
        const choices = node('div', null, 'expedition-choices');
        if (step.choices?.length) for (const choice of step.choices) {
          const button = node('button', choice.label);
          button.type = 'button';
          button.dataset.testid = `expedition-choice-${choice.id}`;
          button.disabled = !step.ready || choice.ready === false || choice.enabled === false;
          if (choice.detail) button.append(node('small', choice.detail));
          button.addEventListener('click', () => {
            this.menuMessage('');
            this.actions.expeditionAction(choice.id);
          });
          choices.append(button);
        }
        else if (step.ready) {
          const button = node('button', step.actionLabel || 'Log step', 'menu-primary');
          button.type = 'button';
          button.dataset.testid = 'expedition-menu-action';
          button.addEventListener('click', () => this.actions.expeditionAction());
          choices.append(button);
        }
        if (choices.childElementCount) row.append(choices);
      } else row.append(node('p', 'Operation complete.'));
      active.append(row, overview);
      rows.push(active, qualification);
    }

    const localSolo = this.actions.canRetainLocalSoloFocus?.();
    for (const [index, route] of (available ?? []).entries()) {
      const isCurrent = route.id === current?.id;
      const finished = (completed ?? []).includes(route.id);
      const row = node('section', null, 'field-card route-card');
      row.dataset.testid = `expedition-route-${route.id}`;
      row.dataset.state = finished ? 'complete' : isCurrent ? 'active' : 'available';
      const selectLabel = !localSolo ? 'Select route' : route.stepIndex > 0 ? 'Return to route'
        : current ? 'Switch route' : 'Select route';
      const button = node('button', finished ? 'Completed' : isCurrent ? 'Active' : selectLabel);
      button.type = 'button';
      button.disabled = finished || isCurrent || route.ready === false;
      button.addEventListener('click', event => {
        const moveFocus = event.detail === 0 && this.actions.canRetainLocalSoloFocus?.();
        if (this.actions.startExpedition(route.id) && moveFocus) this.focusExpeditionStep();
      });
      const routeNumber = this.actions.canRetainLocalSoloFocus?.() ? route.routeNumber ?? index + 1 : index + 1;
      row.append(node('div', `${row.dataset.state} / Route ${String(routeNumber).padStart(2, '0')}`, 'panel-code'), node('h3', route.title));
      if (!finished && !isCurrent && route.stepIndex > 0) row.append(node('p', `Progress saved · ${route.stepIndex} / ${route.totalSteps} steps complete`, 'expedition-waypoint'));
      if (!finished && !isCurrent && route.backgroundTest && this.actions.canRetainLocalSoloFocus?.()) {
        const { elapsed, seconds } = route.backgroundTest;
        const status = node('p', elapsed >= seconds ? 'Test time complete. Return to this route to verify.'
          : `Test progress: ${Math.floor(elapsed)} / ${seconds} s`, 'expedition-waypoint');
        status.dataset.testid = 'expedition-background-test';
        row.append(status);
      }
      if (route.summary) row.append(node('p', route.summary));
      if (!finished && !isCurrent && this.actions.canRetainLocalSoloFocus?.()) {
        const reward = expeditionReward(route.reward);
        if (reward) {
          const preview = node('p', `Operation reward: ${reward}`, 'expedition-waypoint');
          preview.dataset.testid = 'expedition-route-reward';
          row.append(preview);
        }
      }
      if (route.perk) row.append(node('p', `Permanent upgrade: ${route.perk}`, 'expedition-waypoint'));
      if (!button.disabled) button.className = 'menu-primary';
      row.append(button);
      routes.append(row);
    }
    if (routes.childElementCount) rows.push(routes);
    if (rows.length === 1 && !empty) rows.push(node('p', 'No expedition routes are available at this stage.', 'detail'));
    if (completedThisStage?.length && this.actions.canRetainLocalSoloFocus?.()) {
      const log = node('section', null, 'field-card');
      const heading = node('h3', 'Completed this stage');
      heading.id = 'expedition-completed-heading';
      log.setAttribute('aria-labelledby', heading.id);
      const list = node('ul', null, 'expedition-plan');
      for (const route of completedThisStage) {
        const line = node('li');
        line.dataset.testid = `completed-operation-${route.id}`;
        line.append(node('strong', route.title));
        if (route.perk) line.append(node('span', ` · Permanent upgrade: ${route.perk}`, 'expedition-waypoint'));
        list.append(line);
      }
      log.append(heading, list);
      rows.push(log);
    }
    if (earlierUpgrades?.length && this.actions.canRetainLocalSoloFocus?.()) {
      const card = node('section', null, 'field-card');
      const heading = node('h3', 'Upgrades from earlier stages');
      heading.id = 'expedition-earlier-upgrades-heading';
      card.setAttribute('aria-labelledby', heading.id);
      const list = node('ul', null, 'expedition-plan');
      for (const upgrade of earlierUpgrades) {
        const item = node('li');
        item.dataset.testid = `earlier-upgrade-${upgrade.id}`;
        item.append(node('strong', upgrade.label), node('span', ` · Earned from ${upgrade.title}`, 'expedition-waypoint'));
        list.append(item);
      }
      card.append(heading, list);
      rows.push(card);
    }
    if (this.actions.authoredRuin) rows.splice(1, 0, authoredRuinRow(this.actions.authoredRuin()));
    if (this.actions.surveyWreck) rows.splice(1, 0, surveyWreckRow(this.actions.surveyWreck()));
    return rows;
  }

  checklist(phase) {
    const list = el('stage-checklist');
    list.classList.toggle('stage-checklist-status', Boolean(this.actions.canRetainLocalSoloFocus?.()));
    const rows = [
      ...entries(phase.thresholds).map(([id, need]) => [id, labels[id] ?? id, phase.values[id] ?? 0, need]),
      ...entries(phase.requiredMachines).map(([id, need]) => [id, STRUCTURES[id]?.name ?? id, phase.built[id] ?? 0, need]),
    ];
    list.hidden = rows.length === 0;
    if (rows.map(([id]) => id).join() !== list.dataset.keys) {
      list.dataset.keys = rows.map(([id]) => id).join();
      list.replaceChildren(...rows.map(([, label]) => {
        const li = node('li');
        li.append(node('span', label), node('b'));
        return li;
      }));
    }
    rows.forEach(([, , have, need], index) => {
      const li = list.children[index];
      li.dataset.done = String(have >= need);
      text(li.lastChild, `${number.format(have)} / ${number.format(need)}`);
    });
  }

  updateSurvey() {
    const { survey, surveyReady, surveyDone } = this.phase;
    const button = el('submit-survey');
    button.hidden = !survey;
    if (!survey) {
      this.setLocalActionShortcut(button,'G',false);
      return;
    }
    const have = this.inventory?.count(survey.item) ?? 0;
    button.disabled = surveyDone || !surveyReady || have < survey.amount;
    this.setLocalActionShortcut(button,'G',!button.disabled);
    text(button, surveyDone ? `Survey filed · ${nameOf(survey.item)}` : !surveyReady
      ? `${this.actions.canRetainLocalSoloFocus?.() ? `Survey opens at ${number.format(BALANCE.surveyStartsAt * 100)}% metric progress` : 'Survey pending'} · ${have} / ${survey.amount} ${nameOf(survey.item)}`
      : have < survey.amount && this.actions.canRetainLocalSoloFocus?.()
        ? `Need ${survey.amount - have} more ${nameOf(survey.item)} · ${have} / ${survey.amount}`
        : `Submit ${nameOf(survey.item)} survey (G) · ${have} / ${survey.amount}`);
  }

  updateHeading(value) {
    const heading = Math.round(value) % 360;
    const localSolo = this.actions?.canRetainLocalSoloFocus?.() === true;
    if (heading === this.heading && localSolo === this.headingLocalSolo) return;
    const tape = el('compass-tape');
    const readout = el('heading');
    if (localSolo !== this.headingLocalSolo) {
      this.headingLocalSolo = localSolo;
      if (localSolo) {
        tape.setAttribute('role', 'img');
        tape.removeAttribute('aria-hidden');
        readout.removeAttribute('aria-label');
        readout.setAttribute('aria-hidden', 'true');
      } else {
        tape.removeAttribute('role');
        tape.removeAttribute('aria-label');
        tape.setAttribute('aria-hidden', 'true');
        readout.removeAttribute('aria-hidden');
      }
    }
    this.heading = heading;
    const center = Math.round(heading / 15) * 15;
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const degrees = value => String(value).padStart(3, '0');
    for (let index = 0; index < 5; index++) {
      const angle = (center + (index - 2) * 15 + 360) % 360;
      const mark = tape.children[index] ?? tape.appendChild(node('span'));
      text(mark, angle % 45 === 0 ? directions[angle / 45] : index % 2 === 0 ? degrees(angle) : '');
    }
    const index = Math.round(heading / 45) % 8;
    if (localSolo) {
      const spokenDirections = ['North', 'Northeast', 'East', 'Southeast', 'South', 'Southwest', 'West', 'Northwest'];
      tape.setAttribute('aria-label', `Heading: ${spokenDirections[index]}, ${heading} degrees`);
    } else readout.setAttribute('aria-label', `Heading ${directions[index]} ${degrees(heading)} degrees`);
    text(readout, `${degrees(heading)}°`);
  }

  updateHabitatLevel(report) {
    const level=el('habitat-level');
    level.hidden=!report;
    level.dataset.zone=report?.zone ?? '';
    const soloStairLabel = report && soloHabitatStairLabels.get(report.zone);
    text(level,(soloStairLabel && this.actions.canRetainLocalSoloFocus?.() ? soloStairLabel : report?.label) ?? '');
  }

  setGuide(message, { urgent = false } = {}) {
    for (const [id, show] of [['resource-guide', !urgent], ['urgent-guide', urgent]]) {
      const guide = el(id);
      guide.hidden = !show || !message;
      text(guide, show ? message ?? '' : '');
    }
  }

  updateHotbar() {
    const bar = el('hotbar');
    const active = document.activeElement;
    const localSolo = this.actions.canRetainLocalSoloFocus?.();
    const retainFocus = this.mode === 'play' && active?.parentElement === bar && localSolo;
    const focusedSlot = retainFocus ? Number(active.value) : null;
    const buttons = this.inventory.getHotbar().flatMap(({ id, name, count }, index) => {
      if (!id) return [];
      const button = node('button');
      button.type = 'button';
      button.title = ITEMS[id].desc ?? '';
      button.disabled = count <= 0;
      button.value = String(index);
      button.dataset.testid = `slot-${index + 1}`;
      button.setAttribute('aria-label', `Use ${name}. ${count} available.`);
      if (localSolo && !button.disabled) button.setAttribute('aria-keyshortcuts', String(index + 1));
      const short = { oxygen_capsule: 'O₂', water_bottle: 'Water', field_ration: 'Ration' }[id];
      button.append(inventoryIcon(id, ITEMS[id]), node('span', name, short ? 'supply-full' : ''),
        ...(short ? [node('span', short, 'supply-short')] : []), node('strong', `×${count}`), node('kbd', index + 1));
      button.addEventListener('click', () => this.actions.use(index));
      return [button];
    });
    bar.replaceChildren(...buttons);
    if (focusedSlot === null) return;
    const enabled = buttons.filter(button => !button.disabled);
    const next = enabled.find(button => Number(button.value) >= focusedSlot) ?? enabled.at(-1);
    (next ?? el('open-inventory')).focus({ preventScroll: true });
  }

  openMenu(kind) {
    const dialog = el('game-menu');
    const focused = document.activeElement;
    const retainTab = dialog.open && this.actions?.canRetainTouchMenuTabFocus?.() &&
      focused?.parentElement === el('menu-tabs') && focused.dataset.open === kind;
    this.menu = kind;
    if (kind === 'pause') {
      if (this.actions.canRetainLocalSoloFocus?.()) el('pause-pointer-lock').setAttribute('aria-describedby', 'pause-mouse-capture-help');
      else el('pause-pointer-lock').removeAttribute('aria-describedby');
    }
    if (kind === 'guide') {
      const saveMode = this.actions.canRetainLocalSoloFocus?.() ? this.guideSaveMode ?? 'primary' : 'primary';
      for (const mode of ['primary', 'recovery', 'temporary']) el(`guide-save-${mode}`).hidden = mode !== saveMode;
    }
    if (kind === 'guide') el('guide-expeditions-shortcut').hidden = !this.actions.canRetainLocalSoloFocus?.();
    if (kind === 'pause') {
      const shadowHelp = this.actions.canRetainLocalSoloFocus?.();
      el('shadows-help').hidden = !shadowHelp;
      if (shadowHelp) el('shadows').setAttribute('aria-describedby', 'shadows-help');
      else el('shadows').removeAttribute('aria-describedby');
    }
    if (kind === 'pause') el('sprint-toggle-setting').hidden = !this.actions.canRetainLocalSoloFocus?.();
    el('load-confirm').hidden = true;
    if (kind === 'pause') {
      el('tap-mining-setting').hidden = !this.actions.canRetainLocalSoloFocus?.();
      this.updateTapMiningHelp();
    }
    this.menuMessage('');
    this.setMode('menu');
    this.renderMenu(true);
    if (!dialog.open) dialog.showModal();
    if (!retainTab) el('close-menu').focus();
  }

  menuMessage(message, saveResult) {
    text(el('menu-note'), this.menu === 'pause' ? '' : message);
    if (this.menu === 'pause') {
      const status = el('pause-save-status');
      status.hidden = !message;
      status.dataset.result = saveResult ?? (message === 'Saved to this browser.' ? 'saved' : 'error');
      text(status, message);
    }
  }

  renderAutomationGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let card = el('guide-automation');
    if (localSolo && !card) {
      card = node('article', null, 'guide-card');
      card.id = 'guide-automation';
      card.append(node('div', 'AUTOMATION / FIELD GUIDE', 'panel-code'), node('h3', 'Set up automation'));
      for (const { title, stage, text: detail } of automationGuideRows()) {
        const paragraph = node('p');
        paragraph.append(node('strong', title), ` (${stage}). ${detail}`);
        card.append(paragraph);
      }
      el('guide-content').append(card);
    }
    if (card) card.hidden = !localSolo;
  }

  renderBatteryGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let card = el('guide-grid-battery');
    if (localSolo && !card) {
      card = node('article', null, 'guide-card');
      card.id = 'guide-grid-battery';
      const { stage, capacity, maxTransfer } = GRID_BATTERY;
      card.append(node('div', 'POWER / FIELD GUIDE', 'panel-code'), node('h3', 'Store spare grid power'),
        node('p', `At ${STAGES[stage].name}, install the Grid Battery at a Crafting Station. It starts empty.`),
        node('p', 'Spare power charges it first. Any power left can run automation.'),
        node('p', `During a shortfall it supplies up to ${maxTransfer} kW. A full battery lasts ${capacity / maxTransfer} seconds at that rate.`));
      el('guide-content').append(card);
    }
    if (card) card.hidden = !localSolo;
  }

  renderDrillGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let card = el('guide-drill-retrofits');
    if (localSolo && !card) {
      card = node('article', null, 'guide-card');
      card.id = 'guide-drill-retrofits';
      const { kind, stage, benchRange, targetRange } = RETROFIT_BENCH;
      const drill = STRUCTURES.drill_t1;
      const fmt = new Intl.NumberFormat('en', { maximumFractionDigits: 3 });
      card.append(node('div', 'PRESSURE / FIELD GUIDE', 'panel-code'), node('h3', 'Upgrade a Drill T1'),
        node('p', `Complete a ${STAGES[0].name} expedition and reach ${STAGES[stage].name} to unlock the ${STRUCTURES[kind].name}.`),
        node('p', `Place a dry bench within ${benchRange} m of you and the drill. Aim at the dry drill from within ${targetRange} m and use Interact.`),
        node('p', `Base drill: ${drill.powerUse} kW, ${fmt.format(drill.outputs.pressure)} nPa/s at full power.`));
      for (const [retrofit, { label }] of Object.entries(DRILL_RETROFITS)) {
        const modified = projectMachineDefinition({ kind: 'drill_t1', retrofit }, drill);
        const row = node('p');
        row.append(node('strong', label), `: ${modified.powerUse} kW, ${fmt.format(modified.outputs.pressure)} nPa/s at full power.`);
        card.append(row);
      }
      el('guide-content').append(card);
    }
    if (card) card.hidden = !localSolo;
  }

  renderSealedRoomGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let card = el('guide-sealed-room');
    if (localSolo && !card) {
      card = node('article', null, 'guide-card');
      card.id = 'guide-sealed-room';
      const { foundation, shell, seal } = HABITAT;
      card.append(node('div', 'HABITAT / FIELD GUIDE', 'panel-code'), node('h3', 'Build a sealed room'),
        node('p', `Use Build to place a ${foundation.label} on dry, level ground outside the landing zone.`),
        node('p', `Step off the foundation. Fit a ${shell.label}, then add a ${seal.label} from outside.`),
        node('p', 'Walk inside the dry, sealed room to refill oxygen. An unsealed or flooded room will not refill it.'));
      el('guide-content').append(card);
    }
    if (card) card.hidden = !localSolo;
  }

  renderCraftSuppliesGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let card = el('guide-craft-supplies');
    if (localSolo && !card) {
      card = node('article', null, 'guide-card');
      card.id = 'guide-craft-supplies';
      const station = STRUCTURES.crafting_station.name;
      const water = CRAFT_RECIPES.water_bottle;
      const oxygen = CRAFT_RECIPES.oxygen_capsule;
      card.append(node('div', 'SUPPLIES / FIELD GUIDE', 'panel-code'), node('h3', 'Craft field supplies'),
        node('p', `Place a ${station} from Build. Aim at it and press E or tap Interact.`),
        node('p', `${water.cost.ice} Ice makes ${water.qty} ${water.name}. ${oxygen.cost.cobalt} Cobalt makes ${oxygen.qty} ${oxygen.name}.`),
        node('p', 'Use these supplies from the quickbar when away from the pod.'));
      el('guide-content').append(card);
    }
    if (card) card.hidden = !localSolo;
  }

  renderHealthGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let advice = el('guide-health-advice');
    if (localSolo && !advice) {
      advice = node('div');
      advice.id = 'guide-health-advice';
      const { oxygen, hydration } = BALANCE.survival.regenerateAbove;
      const ration = ITEMS.field_ration;
      advice.append(node('p', `Health recovers above ${oxygen} oxygen units and ${hydration}% hydration while you are not taking damage.`),
        node('p', `Use a ${ration.name} from the quickbar to restore up to ${ration.amount} health. It does not refill oxygen or water.`));
      el('guide-health-anchor').after(advice);
    }
    if (advice) advice.hidden = !localSolo;
  }

  renderGrowTrayGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let card = el('guide-grow-tray');
    if (localSolo && !card) {
      card = node('article', null, 'guide-card');
      card.id = 'guide-grow-tray';
      card.append(node('div', 'SUPPLIES / FIELD GUIDE', 'panel-code'), node('h3', 'Grow Field Rations'),
        node('p', `Open the Field Grow Tray at a ${STRUCTURES.crafting_station.name}. Claim one ration and seed, then plant the seed.`),
        node('p', 'Close the menu and keep the station powered to grow more rations.'),
        node('p', 'Return to harvest a ready ration. Harvesting does not need power.'),
        node('p', `Your expedition shares one tray across stations. At full power, it grows one ration every ${GROW_TRAY_CYCLE_SECONDS} seconds and holds up to ${GROW_TRAY_CAPACITY}.`));
      el('guide-content').append(card);
    }
    if (card) card.hidden = !localSolo;
  }

  renderDismantleGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let advice = el('guide-dismantle-advice');
    if (localSolo && !advice) {
      advice = node('div');
      advice.id = 'guide-dismantle-advice';
      advice.append(node('p', 'To reclaim a Wind Turbine, aim at it and press F or tap Remove.'),
        node('p', 'The turbine stays in place if its materials will not fit in your suit.'));
      el('guide-start-terraforming').parentElement.append(advice);
    }
    if (advice) advice.hidden = !localSolo;
  }

  renderGuideMiningControls() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    const tap = localSolo && this.tapMiningControl?.checked === true;
    text(el('guide-mining-touch-verb'), tap ? 'tap' : 'hold');
    text(el('guide-mining-touch-tail'), tap ? ' once per unit' : '');
    text(el('guide-mining-keyboard'), !localSolo ? 'E interact or mine' : tap
      ? 'E interact; tap E once per mined unit' : 'E interact; hold E to mine');
  }

  renderGuideSprintControls() {
    const hint = el('guide-sprint-keyboard');
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    hint.hidden = !localSolo;
    if (!localSolo) return;
    const toggle = el('sprint-toggle')?.checked === true;
    text(hint, toggle ? 'tap Shift to toggle forward sprint; ' : 'hold Shift to sprint forward; ');
  }

  renderCondenserGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let card = el('guide-condenser-water');
    if (localSolo && !card) {
      card = node('article', null, 'guide-card');
      card.id = 'guide-condenser-water';
      const stage = STAGES[MACHINES.condenser.stage].name;
      const condenser = STRUCTURES.condenser.name;
      card.append(node('div', 'SUPPLIES / FIELD GUIDE', 'panel-code'), node('h3', 'Collect bottled water'),
        node('p', `At ${stage}, build and power a ${condenser} to collect Water Bottles.`),
        node('p', 'Aim at it and press E or tap Interact to draw one stored bottle, even without power.'),
        node('p', 'Leave room in your suit. Draw all stored water before dismantling the condenser.'),
        node('p', `At full power, one bottle takes ${CONDENSER_BOTTLE_SECONDS} seconds. Lower power fills more slowly. Stores up to ${CONDENSER_BOTTLE_CAPACITY} bottles.`));
      el('guide-content').append(card);
    }
    if (card) card.hidden = !localSolo;
  }

  renderSurveyGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let card = el('guide-survey');
    if (localSolo && !card) {
      card = node('article', null, 'guide-card');
      card.id = 'guide-survey';
      card.append(node('div', 'TERRAFORMING / FIELD GUIDE', 'panel-code'), node('h3', 'Submit a survey sample'),
        node('p', `If your stage requires a survey, it opens at ${number.format(BALANCE.surveyStartsAt * 100)}% metric progress.`),
        node('p', 'Gather the displayed sample. Press G or open Stage details and tap Submit. Submitting uses the listed materials.'));
      el('guide-content').append(card);
    }
    if (card) card.hidden = !localSolo;
  }

  renderFieldAssignmentGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let card = el('guide-field-assignments');
    if (localSolo && !card) {
      card = node('article', null, 'guide-card');
      card.id = 'guide-field-assignments';
      card.append(node('div', 'TERRAFORMING / FIELD GUIDE', 'panel-code'), node('h3', 'Log a field assignment'),
        node('p', 'Open Stage details to see the current field assignment. Check the requirements, reward and any listed location.'),
        node('p', 'Leave space for the reward. When ready, press J or tap Claim reward in Stage details.'));
      el('guide-content').append(card);
    }
    if (card) card.hidden = !localSolo;
  }

  renderGuideTopicJump() {
    const form = el('guide-topic-jump');
    this.guideTopicBack.remove();
    if (!this.actions.canRetainLocalSoloFocus?.()) {
      form.hidden = true;
      return;
    }
    this.guideTopicHeadings = [...el('guide-content').querySelectorAll(':scope > .guide-card:not([hidden]) > h3')];
    form.hidden = this.guideTopicHeadings.length < 2;
    const select = el('guide-topic');
    select.replaceChildren(new Option('Choose...', ''), ...this.guideTopicHeadings.map((heading, index) =>
      new Option(heading.textContent.trim(), String(index + 1))));
    el('guide-topic-go').disabled = true;
  }

  renderOxygenTankGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let card = el('guide-oxygen-tank');
    if (localSolo && !card) {
      card = node('article', null, 'guide-card');
      card.id = 'guide-oxygen-tank';
      const [mk1, mk2] = OXYGEN_TANKS;
      const capacity = tank => tankCapacity(BALANCE.survival.vitalsMax, tank.tier);
      card.append(node('div', 'OXYGEN / FIELD GUIDE', 'panel-code'), node('h3', 'Fit a larger oxygen tank'),
        node('p', `Fit ${mk1.name} at a ${STRUCTURES.crafting_station.name} to hold ${capacity(mk1)} oxygen units.`),
        node('p', `At ${STAGES[mk2.stage].name}, fit ${mk2.name} after Mk I to hold ${capacity(mk2)} oxygen units.`),
        node('p', 'Fitting a tank adds room, not oxygen. Refill at the landing pod before heading out.'));
      el('guide-content').append(card);
    }
    if (card) card.hidden = !localSolo;
  }

  renderMenu(initial = false) {
    const kind = this.menu;
    const titles = { retrofit: 'Drill retrofit', grid: 'Grid priorities', automation: this.actions.automationTitle?.() ?? 'Field storage', build: 'Build catalog', locker: 'Habitat Locker', inventory: 'Suit inventory', craft: 'Crafting station', expedition: 'Field expeditions', pause: 'Expedition paused', guide: 'How to play' };
    const notes = { retrofit: 'Only one kit fits each drill. Base model: 3 kW, 0.075 nPa/s raw.', grid: 'Manage shortages. Opening this panel pauses the world.', automation: 'World simulation is paused while you inspect this structure.', build: 'Choose a structure, then aim at dry, level ground.', locker: 'Move one item at a time between the suit and this locker.', inventory: 'Supplies and materials in your suit.', craft: 'Use collected materials to make supplies and upgrades.', expedition: 'Select a route, then follow its milestones on the surface.', pause: document.documentElement.classList.contains('rd-coop-on') ? 'Crew progress is saved in the room until it expires.' : '', guide: 'A quick field guide for your first expedition.' };
    text(el('menu-title'), titles[kind]);
    if (initial) {
      const noRouteToSelect = kind === 'expedition' && this.actions.canRetainLocalSoloFocus?.() && this.expedition?.emptyOperationState;
      this.menuMessage(noRouteToSelect ? '' : notes[kind]);
    }
    const list = el('menu-list');
    el('game-menu').dataset.testid = `${kind}-menu`;
    el('game-menu').dataset.menu = kind;
    el('game-menu').toggleAttribute('data-local-solo-build', kind === 'build' && this.actions.canRetainLocalSoloFocus?.());
    el('build-layout').hidden = kind !== 'build';
    list.hidden = !['expedition','automation','locker','grid','retrofit'].includes(kind);
    el('item-layout').hidden = kind !== 'inventory' && kind !== 'craft';
    if (kind === 'guide') el('guide-grid-priority').hidden = !this.actions.canRetainLocalSoloFocus?.();
    el('guide-content').hidden = kind !== 'guide';
    if (kind === 'guide') {
      const stage = this.phase?.stage ?? 0;
      const nightPower = Boolean(this.actions.canRetainLocalSoloFocus?.()) && stage >= MACHINES.solar_panel.stage;
      el('guide-early-grid').hidden = nightPower;
      el('guide-night-grid').hidden = !nightPower;
      el('guide-night-battery').hidden = !nightPower || stage < GRID_BATTERY.stage;
      if (nightPower) {
        const steady = stage >= MACHINES.thermal_generator.stage ? 'Wind Turbines and Thermal Generators' : 'Wind Turbines';
        text(el('guide-night-grid'), `Solar output fades at dusk and reaches zero at night. ${steady} keep producing. Plan nighttime demand around that steady power.`);
        if (stage >= GRID_BATTERY.stage) {
          text(el('guide-night-battery'), `A charged Grid Battery can cover up to ${GRID_BATTERY.maxTransfer} kW of a shortfall while its charge lasts.`);
        }
      }
    }
    el('guide-content').toggleAttribute('data-local-solo-guide', kind === 'guide' && this.actions.canRetainLocalSoloFocus?.());
    if (kind === 'guide') {
      const foodGuide = el('guide-food');
      foodGuide.hidden = !(this.suit?.hunger && this.actions.canRetainLocalSoloFocus?.());
      if (!foodGuide.hidden) {
        text(el('guide-food-ration'), `Use a Field Ration from the quickbar to restore up to ${RATION_FOOD} percentage points of food.`);
        text(el('guide-food-pod'), `The landing pod restores food only up to ${POD_FOOD_RECOVERY_LIMIT}%. If food runs out away from the pod, you lose health.`);
      }
    }
    if (kind === 'guide') el('guide-commissioning').hidden = !this.actions.canRetainLocalSoloFocus?.();
    if (kind === 'guide') {
      const localSolo = this.actions.canRetainLocalSoloFocus?.();
      el('guide-touch-light').hidden = !localSolo;
      el('guide-touch-reset-view').hidden = !localSolo;
    }
    if (kind === 'guide') el('guide-suit-failure').hidden = !this.actions.canRetainLocalSoloFocus?.();
    if (kind === 'guide') {
      const outpost = el('guide-outpost');
      outpost.hidden = !this.actions.canRetainLocalSoloFocus?.();
      if (!outpost.hidden) {
        const baseRadius = BALANCE.survival.outpostRadius;
        const radius = this.actions.outpostRefillRadius?.() ?? baseRadius;
        const upgrade = radius > baseRadius ? `Your expedition upgrade extends your reach.`
          : 'An expedition upgrade can extend that range.';
        text(el('guide-outpost-range'), `Walk within ${number.format(radius)} m of an unlocked, powered outpost and watch the Oxygen meter rise. ${upgrade}`);
        text(el('guide-outpost-power'), `If oxygen does not rise, move closer or check the Oxygen Outpost row in Grid. It needs at least ${Math.round(BALANCE.power.outpostMinFactor * 100)}% power to refill.`);
      }
    }
    if (kind === 'guide') this.renderFieldAssignmentGuide();
    if (kind === 'guide') this.renderSurveyGuide();
    if (kind === 'guide') el('guide-placement-controls').hidden = !this.actions.canRetainLocalSoloFocus?.();
    if (kind === 'guide') this.renderCondenserGuide();
    if (kind === 'guide') this.renderGuideSprintControls();
    if (kind === 'guide') this.renderGuideMiningControls();
    if (kind === 'guide') this.renderDismantleGuide();
    if (kind === 'guide') this.renderHealthGuide();
    if (kind === 'guide') this.renderCraftSuppliesGuide();
    if (kind === 'guide') this.renderGrowTrayGuide();
    if (kind === 'guide') this.renderSealedRoomGuide();
    if (kind === 'guide') this.renderDrillGuide();
    if (kind === 'guide') this.renderBatteryGuide();
    if (kind === 'guide') this.renderAutomationGuide();
    if (kind === 'guide') this.renderLockerGuide();
    if (kind === 'guide') {
      const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
      el('guide-refill-default').hidden = localSolo;
      el('guide-refill-solo').hidden = !localSolo;
      if (initial) el('guide-content').scrollTop = 0;
    }
    el('pause-actions').hidden = kind !== 'pause';
    if (kind === 'pause') el('low-resolution-setting').hidden = !this.actions.canRetainLocalSoloFocus?.();
    if (kind === 'guide') this.renderJetpackGuide();
    for (const tab of el('menu-tabs').children) tab.setAttribute('aria-pressed', String(tab.dataset.open === kind));
    if (kind === 'guide') {
      const local = Boolean(this.actions.canRetainLocalSoloFocus?.());
      let hydration = el('guide-hydration');
      if (local && !hydration) {
        const { waterRecoveryBelow, flaskEffect } = BALANCE.survival;
        hydration = node('article', null, 'guide-card');
        hydration.id = 'guide-hydration';
        hydration.append(node('div', '05 / FIELD GUIDE', 'panel-code'), node('h3', 'Restore hydration'),
          node('p', `Return to the landing pod's safe zone to restore hydration over time, up to ${waterRecoveryBelow}%.`),
          node('p', `Away from the pod, use a Water Bottle from the quickbar to restore up to ${flaskEffect} percentage points.`));
        el('guide-content').append(hydration);
      }
      if (hydration && hydration.hidden === local) hydration.hidden = !local;
    }
    if (kind === 'guide') this.renderOxygenTankGuide();
    if (initial && kind === 'guide') this.renderGuideTopicJump();
    const focus = document.activeElement;
    const focused = list.contains(focus) ? focus.dataset.testid : null;
    const keyboardLockerFocus = kind === 'locker' && focused && this.actions.canRetainLocalSoloFocus?.() && focus.matches(':focus-visible');
    const focusedRoute = list.contains(focus) ? focus.closest('.route-card')?.dataset.testid : null;
    const focusedStep = kind === 'expedition' && focus?.id === 'expedition-active-step' && this.actions.canRetainLocalSoloFocus?.();
    const scroll = el('game-menu').scrollTop;
    let lockerFocusFallback = null;
    if (kind === 'build') this.renderBuild();
    const recipeFocusFallback = kind === 'inventory' || kind === 'craft' ? this.renderItemCatalog(kind) : null;
    if (kind === 'expedition') {
      if(document.documentElement.classList.contains('rd-coop-on'))reconnectRows(list,kind,this.expeditionRows(),initial);
      else list.replaceChildren(...this.expeditionRows());
      if (!initial && focusedStep) this.focusExpeditionStep(true);
      else if (!initial) {
        [...list.querySelectorAll('button:not(:disabled)')].find(button =>
          focused ? button.dataset.testid === focused : focusedRoute && button.closest('.route-card')?.dataset.testid === focusedRoute
        )?.focus({ preventScroll: true });
      }
    } else if (kind === 'automation') {
      list.replaceChildren(...(this.actions.automationRows?.() ?? []));
      if (!initial && focused) [...list.querySelectorAll('button:not(:disabled)')].find(button => button.dataset.testid === focused)?.focus({ preventScroll: true });
    } else if (kind === 'locker') {
      const locker = this.actions.lockerStatus?.();
      list.replaceChildren(...(locker ? this.lockerRows(locker) : [node('p','Step inside the room to use its locker.','detail')]));
      if (!initial && focused) {
        const controls = [...list.querySelectorAll('button:not(:disabled)')];
        const rowId = focus.closest('.item')?.dataset.testid;
        const sameAction = controls.find(button => button.dataset.testid === focused);
        if (sameAction) sameAction.focus({ preventScroll: true });
        else if (keyboardLockerFocus) {
          const row = [...list.children].find(item => item.dataset.testid === rowId);
          if (row) {
            row.tabIndex = -1;
            row.setAttribute('role', 'group');
            row.setAttribute('aria-labelledby', `${rowId}-name`);
            row.setAttribute('aria-describedby', `${rowId}-counts`);
          }
          lockerFocusFallback = row ?? el('close-menu');
        } else (controls.find(button => button.closest('.item')?.dataset.testid === rowId) ?? el('close-menu')).focus({ preventScroll: true });
      }
    } else if (kind === 'grid') {
      const solo = this.actions.canRetainLocalSoloFocus?.();
      renderGridPriority(list, this.actions.gridView?.(), this.actions.gridAction,
        { labelEmptyTiers: solo, describeMode: solo, showOutpostThreshold: solo, describeGroupDelivery: solo });
    } else if (kind === 'retrofit') {
      list.replaceChildren(...this.retrofitRows(this.actions.retrofitView?.()));
    } else list.replaceChildren();
    el('game-menu').scrollTop = initial ? 0 : scroll;
    (recipeFocusFallback ?? lockerFocusFallback)?.focus();
  }

  runRetrofitAction(button, action) {
    const keyboardFocus = button.matches(':focus-visible') && this.actions.canRetainLocalSoloFocus?.();
    if (!this.actions.retrofitAction(action) || !keyboardFocus) return;
    const result = el('menu-note');
    result.tabIndex = -1;
    result.addEventListener('blur', () => result.removeAttribute('tabindex'), { once: true });
    result.focus();
  }

  retrofitRows(view) {
    if (!view) return [node('p','No drill is selected.','detail')];
    const { installed, lock, remove } = view;
    const compare = this.actions.canRetainLocalSoloFocus?.();
    const base = MACHINES.drill_t1;
    const stats = mode => {
      const def = projectMachineDefinition({kind:'drill_t1',retrofit:mode},base);
      const absolute = node('p', `${def.powerUse} kW · ${def.outputs.pressure.toFixed(3)} nPa/s raw`);
      if (!compare) return [absolute];
      const power = def.powerUse - base.powerUse;
      const pressure = 100 * (def.outputs.pressure / base.outputs.pressure - 1);
      const tradeoff = node('p', `Vs. base: ${signed(power)} kW · ${pressure ? `${signed(pressure)}% raw pressure` : 'same raw pressure'}`, 'requirements');
      tradeoff.dataset.testid = 'retrofit-tradeoff';
      return [absolute, tradeoff];
    };
    if (!installed) return Object.entries(DRILL_RETROFITS).map(([mode,kit]) => {
      const row = node('div',null,'item');
      row.dataset.testid = `drill-retrofit-${mode}`;
      row.dataset.locked = String(Boolean(lock));
      const affordable = this.inventory.canAfford(kit.cost);
      const button = node('button',lock ? 'Locked' : 'Fit kit');
      button.type = 'button';
      button.disabled = Boolean(lock) || !affordable;
      button.addEventListener('click',() => this.runRetrofitAction(button, mode));
      const materials = entries(kit.cost).map(([id,n]) => `${nameOf(id)} ${this.inventory.count(id)}/${n}`).join(' · ');
      const condition = lock || (affordable ? '' : 'Missing materials');
      row.append(node('b',kit.label),button,...stats(mode),node('p',[condition,materials].filter(Boolean).join(' · '),'requirements'));
      return row;
    });
    const kit = DRILL_RETROFITS[installed];
    const row = node('div',null,'item');
    row.dataset.testid = 'drill-retrofit-installed';
    const button = node('button','Remove kit');
    button.type = 'button';
    button.disabled = !remove?.ok;
    button.addEventListener('click',() => this.runRetrofitAction(button, 'remove'));
    const credit = entries(kit.cost).map(([id,n]) => `${n} ${nameOf(id)}`).join(' · ');
    const reason = lock || (remove?.reason === 'output_full' ? `Make room for ${nameOf(remove.item)} first.` : 'Returns the kit materials.');
    row.append(node('b',`${kit.label} fitted`),button,...stats(installed),node('p',reason,'requirements'),node('p',credit));
    return [row];
  }

  renderJetpackGuide() {
    const local = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let card = el('guide-jetpack');
    if (local && !card) {
      card = node('article', null, 'guide-card');
      card.id = 'guide-jetpack';
      const controls = node('p', 'While airborne, hold ');
      controls.append(node('kbd', 'Space'), ' (keyboard) or ', node('strong', 'Jump'),
        ' (touch) to boost. Release to stop thrust. Land to recharge.');
      card.append(node('div', 'TRAVERSAL / FIELD GUIDE', 'panel-code'), node('h3', 'Use the jetpack'),
        node('p', `Craft the ${CRAFT_RECIPES.jetpack_upgrade.name} at a Crafting Station.`), controls);
      el('guide-content').append(card);
    }
    if (card) card.hidden = !local;
  }

  renderLockerGuide() {
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    let card = el('guide-locker');
    if (localSolo && !card) {
      card = node('article', null, 'guide-card');
      card.id = 'guide-locker';
      const open = node('p', 'From inside the room, aim at the locker and press ');
      open.append(node('kbd', 'E'), ' or tap ', node('strong', 'Interact / mine'), '.');
      const storage = node('p', `Each locker holds ${LOCKER_CAPACITY} items total. `);
      storage.append(node('strong', 'Store'), ' and ', node('strong', 'Take'), ' move one item at a time.');
      card.append(node('div', 'HABITAT / FIELD GUIDE', 'panel-code'), node('h3', 'Use a Habitat Locker'),
        open, storage, node('p', 'Empty the locker before dismantling it.'));
      el('guide-content').append(card);
    }
    if (card) card.hidden = !localSolo;
  }

  lockerRows({items,used,capacity}) {
    const summary = node('div', null, 'item');
    const lockerFull = used >= capacity && this.actions.canRetainLocalSoloFocus?.();
    summary.dataset.testid = 'locker-capacity';
    summary.append(node('b', 'Storage used'), node('strong', `${used} / ${capacity}`, 'amount'));
    const localSolo = this.actions.canRetainLocalSoloFocus?.();
    const rows = Object.entries(ITEMS).flatMap(([id,item]) => {
      const suit = this.inventory.count(id), stored = items[id] ?? 0;
      if (!suit && !stored) return [];
      const suitStackFull = localSolo && stored > 0 && this.inventory.capacityFor(id) < 1;
      const hintId = `locker-${id}-suit-capacity`;
      const row = node('div', null, 'item');
      row.dataset.testid = `locker-${id}`;
      const name = node('b', null, 'inventory-name');
      name.id = `${row.dataset.testid}-name`;
      name.append(inventoryIcon(id,item), document.createTextNode(item.name));
      const controls = node('div');
      for (const [action,label,enabled] of [['deposit','Store',suit && used<capacity], ['withdraw','Take',stored && !suitStackFull]]) {
        const button = node('button',label);
        button.type = 'button';
        button.disabled = !enabled;
        button.dataset.testid = `locker-${action}-${id}`;
        if (action === 'deposit' && suit && lockerFull) button.setAttribute('aria-describedby', 'locker-full-hint');
        button.setAttribute('aria-label', `${label} one ${item.name}`);
        if (action === 'withdraw' && suitStackFull) button.setAttribute('aria-describedby', hintId);
        button.addEventListener('click', () => this.actions.lockerTransfer(action,id));
        if (controls.children.length) controls.append(document.createTextNode(' '));
        controls.append(button);
      }
      const counts = `Suit: ${suit} · Locker: ${stored}`;
      const status = node('p', counts);
      status.id = `${row.dataset.testid}-counts`;
      if (suitStackFull) {
        const hint = node('span', 'Make room in your suit to take more.', 'requirements');
        hint.id = hintId;
        status.replaceChildren(node('span', counts), ' · ', hint);
      }
      row.append(name, controls, status);
      return [row];
    });
    if (lockerFull) {
      const hint = node('p', 'Locker full. Take an item if your suit has room.', 'requirements');
      hint.id = 'locker-full-hint';
      summary.append(hint);
    }
    return [summary,...(rows.length ? rows : [node('p','No items carried or stored.','detail')])];
  }

  renderItemCatalog(kind) {
    const nav = el('item-catalog');
    const detail = el('item-detail');
    const craft = kind === 'craft';
    const order = [...CONSUMABLE_IDS, ...Object.keys(ITEMS).filter(id => ITEMS[id].kind !== 'consumable')];
    const carried = order.filter(id => this.inventory.count(id) > 0);
    const id = craft ? this.selectedRecipe : this.selectedInventory ?? carried[0];
    const scroll = nav.scrollTop;
    const focused = nav.contains(document.activeElement) ? document.activeElement.dataset.testid : null;
    const craftFocused = document.activeElement?.id === 'craft-selected';
    let selectedRow;
    nav.setAttribute('aria-label', craft ? 'Station recipes' : 'Inventory items');
    if (!craft && this.actions.canRetainLocalSoloFocus?.()) {
      nav.setAttribute('aria-description', 'Use Up and Down to move, Home and End to jump, and Enter to select.');
    } else nav.removeAttribute('aria-description');
    const catalogRow = key => {
      const recipe = craft ? CRAFT_RECIPES[key] : null;
      const itemId = recipe?.output ?? key;
      const locked = recipe && this.actions.craftLock(key);
      const count = this.inventory.count(itemId);
      const label = node('span', null, 'catalog-label');
      label.append(node('b', recipe?.name ?? nameOf(itemId)));
      const button = node('button', null, 'catalog-row');
      button.type = 'button';
      button.dataset.testid = `${kind}-${key}`;
      button.dataset.locked = String(Boolean(locked));
      button.setAttribute('aria-pressed', String(key === id));
      if (key === id) selectedRow = button;
      const status = recipe ? locked ? (recipe.oxygenTankTier ? (/already fitted/i.test(locked) ? 'Fitted' : 'Locked') : recipe.gridBattery ? (/already installed/i.test(locked) ? 'Installed' : 'Locked') : recipe.unique ? 'Installed' : locked.startsWith('Make room') ? 'Full' : 'Locked') : this.inventory.canAfford(recipe.cost) ? 'Ready' : 'Missing' :
        count ? `×${count}` : 'Reference';
      button.append(artImage(itemId, 'icon'), label, node('span', status, 'catalog-power'));
      button.addEventListener('click', () => {
        if (craft) this.selectedRecipe = key;
        else this.selectedInventory = key;
        this.renderItemCatalog(kind);
      });
      return button;
    };
    if (craft) {
      const tray = this.actions.growTrayStatus?.();
      const trayButton = node('button', null, 'catalog-row');
      trayButton.type = 'button';
      trayButton.dataset.testid = 'craft-field-grow-tray';
      if (id === 'field-grow-tray') selectedRow = trayButton;
      trayButton.setAttribute('aria-pressed', String(id === 'field-grow-tray'));
      const trayLabel = node('span', null, 'catalog-label');
      trayLabel.append(node('b','Field Grow Tray'));
      trayButton.append(artImage('grow_tray','icon'),trayLabel,node('span',tray?.kitClaimed ? `${tray.rations}/${tray.capacity}` : 'Optional','catalog-power'));
      trayButton.addEventListener('click', () => {this.selectedRecipe='field-grow-tray';this.renderItemCatalog('craft');});
      nav.replaceChildren(node('h3', 'Station recipes'), ...(tray ? [trayButton] : []), ...(this.actions.authoredRuin ? [...CRAFT_ORDER, 'field_oxygen_capsule'] : CRAFT_ORDER).map(catalogRow));
    }
    else {
      const unowned = order.filter(key => !carried.includes(key));
      nav.replaceChildren(node('h3', 'Carried stock'), ...carried.map(catalogRow),
        ...(!carried.length ? [node('p', 'No items carried.', 'catalog-empty')] : []),
        ...(unowned.length ? [node('h3', 'Item reference'), ...unowned.map(catalogRow)] : []));
    }
    nav.scrollTop = scroll;
    if (focused) [...nav.querySelectorAll('button')].find(button => button.dataset.testid === focused)?.focus({ preventScroll: true });
    if (craft && id === 'field-grow-tray') { this.renderGrowTray(detail, selectedRow); return; }
    if (!id) {
      const empty = node('div', null, 'item-empty build-spec');
      empty.append(node('p', 'Inventory / Empty', 'build-kicker'), node('h3', 'No items carried'),
        node('p', 'Mine deposits for materials or visit a Crafting Station to make supplies.', 'build-description'));
      detail.replaceChildren(empty);
      return;
    }
    const recipe = craft ? CRAFT_RECIPES[id] : null;
    const itemId = recipe?.output ?? id;
    const item = ITEMS[itemId] ?? (recipe?.unique ? {name:recipe.name,kind:'upgrade'} : null);
    if (!item) return;
    const count = this.inventory.count(itemId);
    const type = { consumable: 'Supply', resource: 'Material', component: 'Component', upgrade: 'Upgrade' }[item.kind] ?? 'Item';
    const title = recipe?.name ?? item.name;
    const art = node('div', null, 'build-schematic');
    art.append(node('span', `${type.toUpperCase()} / DATA`), artImage(itemId, 'schematic', `${title} schematic`), node('small', 'SCHEMATIC'));
    const info = node('div', null, 'build-spec');
    info.append(node('p', recipe ? 'Station recipe' : `Item / ${type}`, 'build-kicker'), node('h3', title));
    const capacity = this.suit?.oxygenCapacity;
    const capsuleRefill = !craft && itemId === 'oxygen_capsule' && this.actions.canRetainLocalSoloFocus?.() && Number.isFinite(capacity)
      ? `Restores up to ${number.format(oxygenRefillUnits(capacity, item.amount))} oxygen units (${item.amount}% of your tank).`
      : null;
    const rationDescription = !craft && itemId === 'field_ration' && this.suit?.hunger && this.actions.canRetainLocalSoloFocus?.()
      ? `Restores up to ${item.amount} health and ${RATION_FOOD} food. Does not replace water or oxygen.` : null;
    const deposit = !craft && count === 0 && this.actions.canRetainLocalSoloFocus?.() ? PHASE_RESOURCES[itemId] : null;
    const depositStage = deposit && this.phase && this.phase.stage < deposit.stage ? STAGES[deposit.stage]?.name : null;
    const depositHint = depositStage ? `Deposits appear at ${depositStage}.` : null;
    const description = rationDescription ?? capsuleRefill ?? recipe?.desc ?? item.desc ?? depositHint ?? (item.kind === 'upgrade'
      ? CRAFT_RECIPES.jetpack_upgrade.desc : PHASE_RESOURCES[itemId]?.desc ?? 'Collected material.');
    const blurb = node('p', description, 'build-description');
    info.append(blurb);
    const footer = node('div', null, 'build-footer');
    if (recipe) {
      info.append(this.materialTable(recipe.cost));
      const lock = this.actions.craftLock(id);
      if (recipe.oxygenTankTier && !lock && this.actions.canRetainLocalSoloFocus?.()) {
        const current = this.suit?.oxygenCapacity;
        const expanded = tankCapacity(BALANCE.survival.vitalsMax, recipe.oxygenTankTier);
        if (Number.isFinite(current) && expanded > current) {
          blurb.textContent = `Capacity rises from ${current} to ${expanded} oxygen units. Refill after fitting.`;
        }
      }
      const affordable = this.inventory.canAfford(recipe.cost);
      const button = node('button', `${recipe.oxygenTankTier ? 'Fit' : recipe.gridBattery ? 'Install' : 'Craft'} ${title}`, 'build-select');
      button.id = 'craft-selected';
      button.type = 'button';
      button.disabled = Boolean(lock) || !affordable;
      button.addEventListener('click', () => this.actions.craft(id));
      footer.append(node('p', lock || (affordable ? (recipe.oxygenTankTier ? 'Fitting preserves the oxygen currently in your tank.' : recipe.gridBattery ? 'Charges before field automation, and supports the core grid on a shortfall.' : `Makes ${recipe.qty} ${nameOf(itemId)}.`) : 'Missing materials.')), button);
      detail.replaceChildren(art, info, footer);
      if (craftFocused) {
        if (!button.disabled) button.focus({ preventScroll: true });
        // When the action is exhausted, return to its selected recipe, not the page body.
        else if (this.actions.canRetainLocalSoloFocus?.()) return selectedRow;
      }
    } else {
      const stock = node('div', null, 'item-fact');
      const full = count > 0 && this.actions.canRetainLocalSoloFocus?.() && this.inventory.capacityFor(itemId) === 0;
      const stockLabel = full ? 'Carried · Stack full' : count ? 'Carried' : 'Reference only';
      stock.append(node('b', stockLabel), node('strong', `×${count}`));
      info.append(stock);
      const carriedSupply = item.kind === 'consumable' && count > 0;
      const shortcut = carriedSupply && !el('touch-setting').checked && this.actions.canRetainLocalSoloFocus?.()
        ? this.inventory.getHotbar().findIndex(slot => slot.id === itemId) + 1 : 0;
      const useHint = node('p', carriedSupply ? 'Use supplies from your quickbar while in the field.' :
        !count ? 'Not carried in your suit.' : 'Available from your suit inventory.');
      if (shortcut) useHint.replaceChildren('In the field, press ', node('kbd', shortcut), ' or use the quickbar.');
      footer.append(useHint);
      detail.replaceChildren(art, info, footer);
    }
  }

  renderGrowTray(detail, trayRow) {
    const active = document.activeElement;
    const focusedAction = this.actions.canRetainLocalSoloFocus?.() && detail.contains(active) &&
      active?.matches('button[data-testid^="grow-action-"]:focus-visible') ? active.dataset.testid : null;
    const tray = this.actions.growTrayStatus?.();
    if (!tray) { detail.replaceChildren(); return; }
    const showNext = this.actions.canRetainLocalSoloFocus?.() && tray.planted &&
      tray.power > 0 && tray.rations > 0 && tray.rations < tray.capacity;
    const next = showNext ? ` · Next ration ${tray.percent}%` : '';
    const status = `${tray.rations}/${tray.capacity} rations · Grid ${tray.power}%${next}`;
    const [action,label,copy] = !tray.kitClaimed ? ['claim','Claim kit','Claim one ration and one seed per expedition.'] :
      !tray.planted ? ['plant','Plant seed','Plant one seed to grow recurring rations with station power.'] :
      tray.rations ? ['harvest','Harvest ration',`${status} · ${tray.explainFull && tray.rations >= tray.capacity ?
        'Full. Harvest to make room. No power needed.' : 'Stored rations can be collected without power.'}`] :
      ['harvest','Harvest ration',`${status} · ${tray.power ? `Next ration ${tray.percent}% · Close this menu to grow.` : 'No grid power. Add generation and resume play.'}`];
    const art=node('div',null,'build-schematic');
    art.append(node('span','SUPPLY / DATA'),artImage('grow_tray','schematic','Field Grow Tray schematic'),node('small','SCHEMATIC'));
    const card=node('div',null,'build-spec');card.dataset.testid='field-grow-tray';
    card.append(node('p','Station equipment / Optional','build-kicker'),node('h3','Field Grow Tray'),node('p',copy,'build-description'));
    if (action==='plant') card.append(this.materialTable({sprout_seed:1}));
    const button=node('button',label,'build-select');button.type='button';button.dataset.testid=`grow-action-${action}`;
    button.disabled=(action==='harvest'&&!tray.rations)||(action==='plant'&&!this.inventory.count('sprout_seed'));
    button.addEventListener('click',()=>this.actions.growTrayAction(action));
    const footer=node('div',null,'build-footer');footer.append(button);
    card.append(footer);detail.replaceChildren(art,card);
    if (focusedAction) {
      // Restore the same available action; changed or exhausted actions return to the tray row.
      const target = !button.disabled && button.dataset.testid === focusedAction ? button : trayRow;
      target?.focus({ preventScroll: target === button });
    }
  }

  materialTable(cost) {
    const table = node('table', null, 'build-materials');
    const header = table.createTHead().insertRow();
    for (const column of ['Material', 'Owned', 'Needed']) {
      const cell = node('th', column);
      cell.scope = 'col';
      header.append(cell);
    }
    const rows = table.createTBody();
    for (const [item, needed] of entries(cost)) {
      const owned = this.inventory.count(item);
      const row = rows.insertRow();
      const material = node('th', nameOf(item));
      material.scope = 'row';
      row.append(material, node('td', owned, owned >= needed ? 'enough' : 'short'), node('td', needed));
    }
    return table;
  }

  renderBuild() {
    const list = el('build-list');
    const keyHint = 'Use Up and Down to move, or Home and End to jump to either end of the catalog.';
    if (this.actions.canRetainLocalSoloFocus?.()) list.setAttribute('aria-description', keyHint);
    else list.removeAttribute('aria-description');
    const detail = el('build-detail');
    const locks = new Map(STRUCTURE_ORDER.map(id => [id, this.build.lockReason(id)]));
    const firstBuild = this.needsFirstTurbine(this.phase);
    const scroll = list.scrollTop;
    const focus = document.activeElement;
    const focusedRow = list.contains(focus) ? focus.dataset.testid : null;
    const focusedAction = focus?.id === 'select-structure';
    const id = this.selectedBuild;
    const art = STRUCTURES[id];
    const locked = locks.get(id);
    const ratings = this.actions.perkedBuildPower?.();
    const powerFor = kind => {
      const rating = ratings?.[kind];
      if (Number.isFinite(rating?.produced)) return [`+${number.format(rating.produced)} kW`, 'Adds to grid'];
      if (Number.isFinite(rating?.consumed)) return rating.consumed > 0
        ? [`−${rating.consumed.toFixed(1)} kW`, 'Draws from grid']
        : ['0.0 kW', 'No grid load'];
      return structurePower(STRUCTURES[kind]);
    };
    const localSolo = Boolean(this.actions.canRetainLocalSoloFocus?.());
    const makeRow = kind => {
      const struct = STRUCTURES[kind];
      const lock = locks.get(kind);
      const button = node('button', null, 'catalog-row');
      button.type = 'button';
      button.dataset.testid = `build-${kind}`;
      button.dataset.locked = String(Boolean(lock));
      button.setAttribute('aria-pressed', String(kind === id));
      if (localSolo && !lock) {
        const missing = this.inventory.missingFor(STRUCTURE_COSTS[kind]);
        button.setAttribute('aria-description', missing.length
          ? `Missing: ${missing.map(({ id, need }) => `${need} ${nameOf(id)}`).join(', ')}.`
          : 'Materials available.');
      }
      const label = node('span', null, 'catalog-label');
      label.append(node('b', struct.name));
      if (kind === 'wind_turbine' && firstBuild) label.append(node('small', 'First objective'));
      if (lock) label.append(node('small', STAGES[struct.stage]?.name ?? 'Locked'));
      const solarNow = kind === 'solar_panel' && !lock ? this.actions.solarPanelOutput?.() : null;
      button.append(artImage(kind, 'icon'), label);
      if (Number.isFinite(solarNow)) {
        const output = node('small', `${solarNow > 0 && solarNow < .05 ? '<0.1' : solarNow.toFixed(1)} kW now`);
        output.dataset.testid = 'solar-build-output-now';
        label.append(output);
      } else button.append(lock ? hudIcon('lock') : node('span', powerFor(kind)[0], 'catalog-power'));
      button.addEventListener('click', () => { this.selectedBuild = kind; this.renderBuild(); });
      return button;
    };
    const habitatChoices = this.actions.habitatChoices?.();
    const habitatRows = habitatChoices ? [node('h3', 'Habitat'), ...Object.entries(habitatChoices).map(([kind, part]) => {
      const button = node('button', null, 'catalog-row');
      button.type = 'button';
      button.dataset.testid = `build-habitat-${kind}`;
      button.disabled = !this.inventory.canAfford(part.cost);
      const label = node('span', null, 'catalog-label');
      const cost = entries(part.cost).map(([id, amount]) => `${nameOf(id)} ${amount}`).join(' · ');
      const missing = button.disabled && this.actions.canRetainLocalSoloFocus?.()
        ? this.inventory.missingFor(part.cost).map(({ id, need }) => `${need}\u00a0${nameOf(id)}`).join(' · ') : '';
      const materials = node('small', missing ? `Missing: ${missing}` : cost);
      if (missing) materials.title = `Total cost: ${cost}`;
      label.append(node('b', part.label), materials);
      button.append(hudIcon(button.disabled ? 'lock' : 'build'), label);
      button.addEventListener('click', () => this.actions.habitatPlace(kind));
      return button;
    })] : [];
    list.replaceChildren(...[false, true].flatMap(lockedGroup => {
      const rows = STRUCTURE_ORDER.filter(kind => Boolean(locks.get(kind)) === lockedGroup);
      const heading = lockedGroup ? 'Locked' : this.actions.canRetainLocalSoloFocus?.()
        ? `Unlocked · ${rows.filter(kind => this.inventory.canAfford(STRUCTURE_COSTS[kind])).length} affordable`
        : 'Buildable';
      const group = rows.length ? [node('h3', heading), ...rows.map(makeRow)] : [];
      return lockedGroup ? [...habitatRows, ...group] : group;
    }));

    const schematic = node('div', null, 'build-schematic');
    const installed = this.actions.canRetainLocalSoloFocus?.()
      ? this.build.buildings.reduce((count, entry) => count + Number(entry.kind === id), 0) : null;
    const schematicLabel = node('span', installed === null
      ? (id === 'wind_turbine' ? 'POWER / 01' : 'STRUCTURE DATA') : `${installed} installed`);
    if (installed !== null) schematicLabel.dataset.testid = 'build-installed-count';
    schematic.append(schematicLabel, artImage(id, 'schematic', `${art.name} schematic`), node('small', 'SCHEMATIC'));
    const info = node('div', null, 'build-spec');
    const power = powerFor(id);
    const refillRadius = id === 'oxygen_outpost' && this.actions.canRetainLocalSoloFocus?.() ? this.actions.outpostRefillRadius?.() : null;
    const description = id === 'wind_turbine' ? 'Generates power day and night.'
      : Number.isFinite(refillRadius) ? `Refills oxygen within ${number.format(refillRadius)} m when sufficiently powered.` : art.desc;
    info.append(node('p', art.powerProduce || art.powerProduceDay ? 'Power generation' : 'Surface structure', 'build-kicker'),
      node('h3', art.name), node('p', description, 'build-description'));
    const grid = node('div', null, 'build-grid');
    grid.append(hudIcon('power'), node('span', power[1]), node('strong', power[0]));
    info.append(grid);
    const effects = describeStructure(id).split('  |  ').filter(part => part && !part.includes('kW'));
    if (effects.length) info.append(node('p', effects.join(' · '), 'detail'));
    const cost = STRUCTURE_COSTS[id];
    info.append(this.materialTable(cost));
    if (this.actions.canRetainLocalSoloFocus?.()) {
      const clearance = node('p', `Placement radius: ${art.radius} m · Extra gap between structures: ${BALANCE.build.separation} m`, 'detail');
      clearance.dataset.testid = 'build-placement-radius';
      info.append(clearance);
    }
    const affordable = this.inventory.canAfford(cost);
    const missing = !locked && !affordable && !document.documentElement.classList.contains('rd-coop-on')
      ? this.inventory.missingFor(cost).map(({ id, need }) => `${need}\u00a0${nameOf(id)}`).join(' · ')
      : '';
    const hintText = locked || (affordable ? 'Aim at dry, level ground to place.' : 'Missing materials.');
    const hint = node('p', missing ? `Missing: ${missing}` : hintText);
    hint.id = 'build-placement-hint';
    const footer = node('div', null, 'build-footer');
    const select = node('button', `Select ${art.name}`, 'build-select');
    select.id = 'select-structure';
    select.type = 'button';
    select.disabled = Boolean(locked) || !affordable;
    select.setAttribute('aria-describedby', hint.id);
    select.addEventListener('click', () => this.actions.build(id));
    footer.append(hint, select);
    const resetDetail = detail.scrollTop > 0 && detail.querySelector('.build-spec h3')?.textContent !== art.name;
    detail.replaceChildren(schematic, info, footer);
    if (resetDetail && getComputedStyle(info).display === 'contents') detail.scrollTop = 0;
    list.scrollTop = scroll;
    if (focusedRow) [...list.querySelectorAll('button')].find(row => row.dataset.testid === focusedRow)?.focus({ preventScroll: true });
    if (focusedAction && !select.disabled) select.focus({ preventScroll: true });
  }

}

const soloHabitatStairLabels = new Map([
  ['lowerFlight', 'Lower stairs · Amber treads'],
  ['landing', 'Landing · Cross to other stairs'],
  ['upperFlight', 'Upper stairs · Teal treads'],
]);
