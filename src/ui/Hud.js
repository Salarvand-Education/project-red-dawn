import { ITEMS, CONSUMABLE_IDS } from '../player/Inventory.js';
import { renderGridPriority } from './GridPriorityPanel.js';
import { HUNGER_MODES } from '../player/Hunger.js';
import { authoredRuinRow } from './AuthoredRuinMap.js';
import { surveyWreckRow } from './SurveyWreckMap.js';
import { STRUCTURES, describeStructure } from '../gameplay/Machines.js';
import { STRUCTURE_COSTS, STRUCTURE_ORDER, CRAFT_RECIPES, CRAFT_ORDER } from '../gameplay/Recipes.js';
import { BALANCE, PHASE_RESOURCES, STAGES, MACHINES } from '../gameplay/TerraformBalance.js';
import { DRILL_RETROFITS, projectMachineDefinition } from '../gameplay/MachineRetrofits.js';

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
const el = id => document.getElementById(id);
const nameOf = id => ITEMS[id]?.name ?? id;
const entries = record => Object.entries(record ?? {});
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
    on('player:fuel', ({ fuel, unlocked }) => this.updateFuel(fuel, unlocked));
    on('time:change', ({ label, daylight }) => {
      text(el('clock'), label);
      this.daylight = daylight;
      if (this.suit) this.updateVitals(this.suit);
      if (this.power) this.updatePower(this.power);
    });
  }

  connect({ inventory, build, settings, actions }) {
    Object.assign(this, { inventory, build, settings, actions });
    this.bus.on('inventory:changed', () => {
      this.updateHotbar();
      if (this.phase) this.updateSurvey();
      if (this.mode === 'menu') this.renderMenu();
    });
    el('quickbar').addEventListener('keydown', event => {
      // A held Enter must not consume another supply or open Pack after focus moves there.
      if (event.key === 'Enter' && event.repeat && event.target.matches('#hotbar button, #open-inventory') &&
          this.actions.canRetainLocalSoloFocus?.()) event.preventDefault();
    });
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
      load: () => { el('load-confirm').hidden = false; el('cancel-load').focus(); },
      'confirm-load': actions.load, 'cancel-load': () => { el('load-confirm').hidden = true; el('load').focus(); },
      place: actions.interact, rotate: actions.rotate, 'cancel-placement': actions.cancel,
      'submit-survey': actions.survey, 'finish-field-job': actions.fieldJob,
      'expedition-live-action': () => this.runLiveExpeditionAction(),
    })) el(id).addEventListener('click', () => { this.bus.emit('ui:click'); fn(); });
    for (const button of document.querySelectorAll('[data-open]')) {
      button.addEventListener('click', () => actions.menu(button.dataset.open));
    }
    el('game-menu').addEventListener('cancel', event => { event.preventDefault(); actions.resume(); });
    for (const [id, field] of Object.entries({ 'pointer-lock': 'pointerLock', 'pause-pointer-lock': 'pointerLock', mute: 'mute', 'touch-setting': 'touch', shadows: 'shadows' })) {
      el(id).addEventListener('change', () => actions.setting(field, el(id).checked));
    }
    if (actions.steadyCameraAvailable) {
      el('steady-camera-setting').hidden = false;
      el('steady-camera').addEventListener('change', () => actions.setting('steadyCamera', el('steady-camera').checked));
    }
    if (actions.setHunger) this.mountHungerPreference();
    this.setSettings(settings);
    if (this.expedition) this.updateExpedition(this.expedition);
  }

  setSettings(settings) {
    el('pointer-lock').checked = el('pause-pointer-lock').checked = settings.pointerLock;
    el('mute').checked = settings.mute;
    el('touch-setting').checked = settings.touch;
    el('shadows').checked = settings.shadows;
    el('steady-camera').checked = settings.steadyCamera === true;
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

  openNewConfirmation(replace) {
    this.showSaveNotice('');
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
    el('deploy').focus();
  }

  setRecoveryMode(active, temporary = false) {
    el('save').disabled = temporary;
    el('recovery-slot-label').hidden = !active;
    text(el('save'), active ? 'Save recovery copy' : 'Save game');
    text(el('load'), active ? 'Load recovery copy' : 'Load game');
    text(el('confirm-load'), active ? 'Load saved recovery copy' : 'Load saved game');
    text(el('load-copy-warning'), active ? 'Replace unsaved recovery progress with the saved recovery copy?' : 'Load saved expedition? This replaces unsaved progress.');
  }

  setSaved(available) {
    el('continue').hidden = !available;
    el('load').disabled = !available;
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

  setPrompt(html) {
    // Interaction builds this markup only from the checked-in game strings and numeric node state.
    if (html === this.prompt) return;
    this.prompt = html;
    const prompt = el('prompt');
    prompt.hidden = !html || this.mode !== 'play';
    prompt.innerHTML = html || '';
  }

  setMiningProgress(value) {
    const progress = el('mine-progress');
    if (progress && progress.value !== value) progress.value = value;
  }

  setTargetState(kind) {
    el('crosshair').dataset.target = kind ?? (this.build?.isPlacing ? 'build' : 'none');
  }

  setPlacement(active, valid = false, canRotate = true) {
    el('placement-controls').hidden = this.mode !== 'play' || !active;
    el('place').disabled = !valid;
    el('rotate').hidden = !canRotate;
  }

  toast(message, kind) {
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
    text(body, message);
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
    this.meter('oxygen', 100 * data.oxygen / capacity);
    for (const id of ['hydration', 'health']) this.meter(id, data[id]);
    const oxygen = el('oxygen');
    const quantity = `${Math.round(data.oxygen)} of ${capacity} oxygen units`;
    if (data.oxygenTankTier) {
      oxygen.setAttribute('aria-valuetext', quantity);
      text(el('oxygen-number'), `${Math.round(data.oxygen)}/${capacity}`);
    } else oxygen.removeAttribute('aria-valuetext');
    const low = data.oxygen < BALANCE.survival.warningBelow.oxygen;
    oxygen.parentElement.dataset.state = data.inSafeZone ? 'refill' : low ? 'low' : 'normal';
    const sustained=document.documentElement.classList.contains('rd-coop-on')&&this.phase?.oxygenSustained===true;
    const noDrain = sustained || BALANCE.survival.phaseOxygenUse[this.phase?.stage ?? 0] === 0;
    const note = el('oxygen-note');
    note.dataset.tone = sustained ? 'good' : low && !data.inSafeZone ? 'warn' : data.inSafeZone || noDrain ? 'good' : '';
    const advice = sustained ? 'Atmosphere sustains oxygen' : data.inSafeZone ? 'Refilling in a safe zone' : noDrain ? 'Atmosphere sustains oxygen' : low
      ? 'Low oxygen. Use a capsule or return to safety.' : this.daylight === 0 ? 'Night increases oxygen use' : 'Return to the pod to refill';
    text(note, advice);
    this.updateHunger(data.hunger);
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
      row.append(label,value,meter);
      el('fuel-row').after(row);
      this.hungerMeter={row,value,meter};
    }
    if (this.hungerMeter) {
      const {row,value,meter}=this.hungerMeter;
      row.hidden=!status;
      if (status) {
        const shown=Math.round(status.food);
        text(value,status.low ? `Low ${shown}%` : `${shown}%`);
        meter.value=status.food;
        row.dataset.state=status.low ? 'low' : 'normal';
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
    group.append(node('p','Hunger for this expedition','controls-help'),buttons,
      node('p','Relaxed drains half as fast as Standard. Empty food costs health; rations and the landing pod help. Saved with this expedition.','controls-help'));
    el('pause-actions').querySelector('.game-settings').after(group);
  }

  meter(id, value) {
    el(id).value = value ?? 0;
    text(el(`${id}-number`), `${Math.round(value ?? 0)}%`);
  }

  updateFuel(fuel, unlocked) {
    el('fuel-row').hidden = !unlocked;
    if (unlocked) this.meter('fuel', fuel * 100);
  }

  updatePower(power) {
    this.power = power;
    const { produced, consumed, low, factor } = power;
    const state = low ? 'low' : produced > 0 ? 'online' : 'idle';
    el('power-number').closest('[data-testid=power-status]').dataset.state = state;
    text(el('power-number'), `${number.format(produced)} / ${number.format(consumed)} kW`);
    const note = el('power-note');
    note.dataset.tone = low ? 'warn' : produced > 0 ? 'good' : '';
    const showReserve = !low && produced > 0;
    const atNight = this.daylight <= 0;
    const status = el('power-status-note');
    const solar = el('power-solar');
    const mode = low ? `Shortfall · ${Math.round(factor * 100)}% grid output` : showReserve ? 'Supply / demand' : 'No generation';
    text(el('power-mode'), power.priority?.mode === 'priority' ? `Priority · ${Math.round(factor * 100)}% grid supply` : mode);
    const { battery } = power;
    const saved = battery ? Math.round(100*battery.energy/battery.capacity) : 0;
    const flow = battery?.discharging > 0 ? ` · +${number.format(battery.discharging)}\u00a0kW`
      : battery?.charging > 0 ? ' · Charging' : '';
    text(status, battery ? `Battery ${saved}%${flow}` : showReserve ? `${signed(produced - consumed)} kW reserve` : '');
    status.hidden = status.previousElementSibling.hidden = !showReserve && !battery;
    solar.hidden = solar.previousElementSibling.hidden = !atNight;
  }

  updateMission(phase) {
    const stageChanged = this.phase?.stage !== phase.stage;
    this.phase = phase;
    text(el('stage-index'), `${String(phase.stage + 1).padStart(2, '0')} / ${String(STAGES.length).padStart(2, '0')}`);
    text(el('stage-name'), phase.stageName);
    text(el('next-stage'), phase.nextStage ?? 'Planet complete');
    const meter = el('stage-progress');
    meter.value = phase.nextProgress;
    const metricReadout = el('stage-metric-readout');
    const showMetricReadout = Boolean(phase.nextStage) && !document.documentElement.classList.contains('rd-coop-on');
    if (metricReadout.hidden === showMetricReadout) metricReadout.hidden = !showMetricReadout;
    if (showMetricReadout) {
      const full = phase.nextProgress >= 1;
      const percent = full ? 100 : Math.min(99, Math.floor(phase.nextProgress * 100));
      text(metricReadout, full ? 'Metric targets met. Check other stage requirements.' : `Metric progress: ${percent}%`);
      const describedBy = full ? metricReadout.id : null;
      if (meter.getAttribute('aria-describedby') !== describedBy) {
        if (describedBy) meter.setAttribute('aria-describedby', describedBy);
        else meter.removeAttribute('aria-describedby');
      }
    } else if (meter.hasAttribute('aria-describedby')) meter.removeAttribute('aria-describedby');
    const meterLabel = showMetricReadout ? 'Next-stage metric progress' : 'Next stage progress';
    if (meter.getAttribute('aria-label') !== meterLabel) meter.setAttribute('aria-label', meterLabel);
    const firstBuild = phase.stage === 0 && !(phase.built?.wind_turbine > 0);
    const goal = phase.inactive ? `Production paused while idle. Move or act to resume. ${phase.goal}` : phase.goal;
    text(el('objective-title'), firstBuild ? 'Build wind power' : 'Next objective');
    text(el('next-objective'), firstBuild && !phase.inactive ? 'Place a Wind Turbine on clear, level ground.' : goal);
    text(el('phase-goal'), goal);
    el('phase-goal').hidden = !firstBuild;
    el('objective-build').hidden = !firstBuild;
    el('pod-tip').hidden = !firstBuild;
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
    this.updateFieldJob(phase.fieldJob);
  }

  updateFieldJob(job) {
    const box = el('field-job');
    box.hidden = !job;
    if (!job) return;
    text(el('field-job-title'), job.title);
    text(el('field-job-detail'), [job.detail, typeof job.progress === 'number'
      ? `${Math.round(job.progress * 100)}% of assignments logged` : job.progress].filter(Boolean).join(' · '));
    const reward = typeof job.reward === 'string' ? job.reward : entries(job.reward).map(([key, count]) => `${count} ${nameOf(key)}`).join(', ');
    el('field-job-reward').hidden = !reward;
    text(el('field-job-reward'), reward ? `Reward: ${reward}` : '');
    el('finish-field-job').disabled = !job.ready;
  }

  // Authoritative requirements and actions come from ExpeditionManager. The HUD formats them only.
  updateExpedition(report) {
    this.expedition = report;
    const enabled = Boolean(report && this.actions?.startExpedition && this.actions?.expeditionAction);
    for (const id of ['expedition-panel', 'open-expeditions', 'expedition-tab']) el(id).hidden = !enabled;
    if (!enabled) return;
    const { current, available, qualifies } = report;
    const { step } = current ?? {};
    el('expedition-panel').dataset.idle = String(!step);
    const count = available?.length ?? 0;
    const title = step?.title ?? (qualifies ? 'Stage operation logged' : count ? 'Choose an operation' : 'No operations available');
    text(el('expedition-current'), title);
    const order = el('expedition-step-number');
    text(order, current && Number.isFinite(current.stepIndex) && current.totalSteps ? `${Math.min(current.totalSteps, current.stepIndex + 1)} / ${current.totalSteps}` : '');
    const nextCheck = step?.checks?.find(check => check && typeof check === 'object' && (check.ok ?? check.done ?? check.met) === false)?.label;
    const testTime = step?.running && step.seconds ? `Test: ${Math.floor(step.elapsed ?? 0)} / ${step.seconds} s` : '';
    text(el('expedition-step'), step ? [nextCheck || step.detail, testTime].filter(Boolean).join(' · ') :
      qualifies ? 'This phase has a completed operation.' : count ? 'Open Expeditions to choose a route.' : 'Check back at the next stage.');
    const waypoint = el('expedition-waypoint');
    const direction = this.expeditionWaypoint(step);
    waypoint.hidden = !direction;
    text(waypoint, direction);
    const progress = el('expedition-progress');
    progress.hidden = !(step?.running && step.seconds > 0 && Number.isFinite(step.progress));
    progress.value = step?.progress ?? 0;
    const live = el('expedition-live-action');
    live.hidden = !step?.ready;
    text(live, step?.choices?.length ? 'Choose action (X)' : `${step?.actionLabel || 'Log step'} (C)`);
    if (this.mode === 'menu' && this.menu === 'expedition') this.renderMenu();
  }

  expeditionWaypoint(step) {
    if (!step) return '';
    const siteName = typeof step.site === 'string' ? step.site : step.site?.title ?? step.site?.name;
    const distance = Number.isFinite(step.distance) ? `${Math.ceil(Math.max(0, step.distance))} m` : '';
    return [siteName, [distance, step.heading].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  }

  runLiveExpeditionAction() {
    const step = this.expedition?.current?.step;
    if (!step?.ready) return;
    if (step.choices?.length) this.actions.menu('expedition');
    else this.actions.expeditionAction();
  }

  expeditionRows() {
    const { current, available, completed, qualifies } = this.expedition ?? {};
    const rows = [];
    const qualification = node('p', qualifies ? 'Stage requirement met. Other operations are optional.' :
      'Complete one operation this phase to qualify for the next stage.', 'expedition-qualification');
    qualification.dataset.testid = 'expedition-qualification';
    qualification.dataset.qualified = String(Boolean(qualifies));
    if (!current) rows.push(qualification);
    const routes = node('div', null, 'expedition-routes');

    if (current) {
      const { step } = current;
      const active = node('div', null, 'expedition-active');
      const row = node('section', null, 'field-card expedition-detail');
      row.dataset.testid = 'expedition-active-detail';
      const stepNumber = Number.isFinite(current.stepIndex) ? `${Math.min(current.totalSteps, current.stepIndex + 1)} of ${current.totalSteps}` : '';
      row.append(node('div', [step?.kind === 'commission' ? 'Commissioning' : 'Active', stepNumber && `Step ${stepNumber}`].filter(Boolean).join(' / '), 'panel-code'),
        node('h3', step?.title ?? current.title));
      if (!step && current.summary) row.append(node('p', current.summary));
      const overview = node('section', null, 'field-card expedition-overview');
      overview.append(node('div', 'Operation plan', 'panel-code'), node('h3', current.title));
      if (current.steps?.length) {
        const plan = node('ol', null, 'expedition-plan');
        plan.dataset.testid = 'expedition-plan';
        for (const [index, milestone] of current.steps.entries()) {
          const item = node('li', milestone.title);
          item.dataset.done = String(Boolean(milestone.done));
          if (index === current.stepIndex) item.setAttribute('aria-current', 'step');
          plan.append(item);
        }
        overview.append(plan);
      }
      const reward = entries(current.reward).map(([id, count]) => `${count} ${nameOf(id)}`).join(' · ');
      if (reward) overview.append(node('p', `Operation reward: ${reward}`, 'expedition-waypoint'));
      if (current.perk) overview.append(node('p', `Permanent upgrade: ${current.perk}`, 'expedition-waypoint'));
      if (step) {
        if (step.detail) row.append(node('p', step.detail));
        const direction = this.expeditionWaypoint(step);
        if (direction) row.append(node('p', direction, 'expedition-waypoint'));
        if (step.running && step.seconds) {
          const progress = node('progress', null, 'expedition-meter');
          progress.max = step.seconds;
          progress.value = step.elapsed ?? 0;
          progress.setAttribute('aria-label', 'Commissioning test progress');
          row.append(node('p', `Test progress: ${Math.floor(step.elapsed ?? 0)} / ${step.seconds} seconds`, 'expedition-waypoint'), progress);
        }
        if (step.checks?.length) {
          const checks = node('ul', null, 'expedition-checks');
          checks.dataset.testid = 'expedition-checklist';
          for (const check of step.checks) {
            const label = typeof check === 'string' ? check : check.label ?? check.detail ?? check.title ?? '';
            if (!label) continue;
            const item = node('li', label);
            if (typeof check !== 'string') item.dataset.done = String(Boolean(check.done ?? check.met ?? check.ok));
            checks.append(item);
          }
          checks.setAttribute('aria-label', 'Current step checks');
          overview.append(node('div', 'Current checks', 'panel-code expedition-check-label'), checks);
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

    for (const [index, route] of (available ?? []).entries()) {
      const isCurrent = route.id === current?.id;
      const finished = (completed ?? []).includes(route.id);
      const row = node('section', null, 'field-card route-card');
      row.dataset.testid = `expedition-route-${route.id}`;
      row.dataset.state = finished ? 'complete' : isCurrent ? 'active' : 'available';
      const button = node('button', finished ? 'Completed' : isCurrent ? 'Active' : 'Select route');
      button.type = 'button';
      button.disabled = finished || isCurrent || route.ready === false;
      button.addEventListener('click', () => this.actions.startExpedition(route.id));
      row.append(node('div', `${row.dataset.state} / Route ${String(index + 1).padStart(2, '0')}`, 'panel-code'), node('h3', route.title));
      if (!finished && !isCurrent && route.stepIndex > 0) row.append(node('p', `Progress saved · ${route.stepIndex} / ${route.totalSteps} steps complete`, 'expedition-waypoint'));
      if (route.summary) row.append(node('p', route.summary));
      if (route.perk) row.append(node('p', `Permanent upgrade: ${route.perk}`, 'expedition-waypoint'));
      if (!button.disabled) button.className = 'menu-primary';
      row.append(button);
      routes.append(row);
    }
    if (routes.childElementCount) rows.push(routes);
    if (rows.length === 1) rows.push(node('p', 'No expedition routes are available at this stage.', 'detail'));
    if (this.actions.authoredRuin) rows.splice(1, 0, authoredRuinRow(this.actions.authoredRuin()));
    if (this.actions.surveyWreck) rows.splice(1, 0, surveyWreckRow(this.actions.surveyWreck()));
    return rows;
  }

  checklist(phase) {
    const list = el('stage-checklist');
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
    if (!survey) return;
    const have = this.inventory?.count(survey.item) ?? 0;
    button.disabled = surveyDone || !surveyReady || have < survey.amount;
    text(button, surveyDone ? `Survey filed · ${nameOf(survey.item)}` : !surveyReady
      ? `Survey pending · ${have} / ${survey.amount} ${nameOf(survey.item)}`
      : `Submit ${nameOf(survey.item)} survey (G) · ${have} / ${survey.amount}`);
  }

  updateHeading(value) {
    const heading = Math.round(value) % 360;
    if (heading === this.heading) return;
    this.heading = heading;
    const center = Math.round(heading / 15) * 15;
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const degrees = value => String(value).padStart(3, '0');
    const tape = el('compass-tape');
    for (let index = 0; index < 5; index++) {
      const angle = (center + (index - 2) * 15 + 360) % 360;
      const mark = tape.children[index] ?? tape.appendChild(node('span'));
      text(mark, angle % 45 === 0 ? directions[angle / 45] : index % 2 === 0 ? degrees(angle) : '');
    }
    const direction = directions[Math.round(heading / 45) % 8];
    el('heading').setAttribute('aria-label', `Heading ${direction} ${degrees(heading)} degrees`);
    text(el('heading'), `${degrees(heading)}°`);
  }

  updateHabitatLevel(report) {
    const level=el('habitat-level');
    level.hidden=!report;
    level.dataset.zone=report?.zone ?? '';
    text(level,report?.label ?? '');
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
    const retainFocus = this.mode === 'play' && active?.parentElement === bar &&
      this.actions.canRetainLocalSoloFocus?.();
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
    el('load-confirm').hidden = true;
    this.menuMessage('');
    this.setMode('menu');
    this.renderMenu(true);
    if (!dialog.open) dialog.showModal();
    if (!retainTab) el('close-menu').focus();
  }

  menuMessage(message) {
    text(el('menu-note'), this.menu === 'pause' ? '' : message);
    if (this.menu === 'pause') {
      const status = el('pause-save-status');
      status.hidden = !message;
      status.dataset.result = message === 'Saved to this browser.' ? 'saved' : 'error';
      text(status, message);
    }
  }

  renderMenu(initial = false) {
    const kind = this.menu;
    const titles = { retrofit: 'Drill retrofit', grid: 'Grid priorities', automation: this.actions.automationTitle?.() ?? 'Field storage', build: 'Build catalog', locker: 'Habitat Locker', inventory: 'Suit inventory', craft: 'Crafting station', expedition: 'Field expeditions', pause: 'Expedition paused', guide: 'How to play' };
    const notes = { retrofit: 'Only one kit fits each drill. Base model: 3 kW, 0.075 nPa/s raw.', grid: 'Manage shortages. Opening this panel pauses the world.', automation: 'World simulation is paused while you inspect this structure.', build: 'Choose a structure, then aim at dry, level ground.', locker: 'Move one item at a time between the suit and this locker.', inventory: 'Supplies and materials in your suit.', craft: 'Use collected materials to make supplies and upgrades.', expedition: 'Select a route, then follow its milestones on the surface.', pause: document.documentElement.classList.contains('rd-coop-on') ? 'Crew progress is saved in the room until it expires.' : '', guide: 'A quick field guide for your first expedition.' };
    text(el('menu-title'), titles[kind]);
    if (initial) this.menuMessage(notes[kind]);
    const list = el('menu-list');
    el('game-menu').dataset.testid = `${kind}-menu`;
    el('game-menu').dataset.menu = kind;
    el('build-layout').hidden = kind !== 'build';
    list.hidden = !['expedition','automation','locker','grid','retrofit'].includes(kind);
    el('item-layout').hidden = kind !== 'inventory' && kind !== 'craft';
    el('guide-content').hidden = kind !== 'guide';
    if (initial && kind === 'guide') el('guide-content').scrollTop = 0;
    el('pause-actions').hidden = kind !== 'pause';
    for (const tab of el('menu-tabs').children) tab.setAttribute('aria-pressed', String(tab.dataset.open === kind));
    const focus = document.activeElement;
    const focused = list.contains(focus) ? focus.dataset.testid : null;
    const focusedRoute = list.contains(focus) ? focus.closest('.route-card')?.dataset.testid : null;
    const scroll = el('game-menu').scrollTop;
    if (kind === 'build') this.renderBuild();
    const recipeFocusFallback = kind === 'inventory' || kind === 'craft' ? this.renderItemCatalog(kind) : null;
    if (kind === 'expedition') {
      if(document.documentElement.classList.contains('rd-coop-on'))reconnectRows(list,kind,this.expeditionRows(),initial);
      else list.replaceChildren(...this.expeditionRows());
      if (!initial) {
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
        (controls.find(button => button.dataset.testid === focused) ??
          controls.find(button => button.closest('.item')?.dataset.testid === rowId) ?? el('close-menu')).focus({ preventScroll: true });
      }
    } else if (kind === 'grid') {
      renderGridPriority(list, this.actions.gridView?.(), this.actions.gridAction);
    } else if (kind === 'retrofit') {
      list.replaceChildren(...this.retrofitRows(this.actions.retrofitView?.()));
    } else list.replaceChildren();
    el('game-menu').scrollTop = initial ? 0 : scroll;
    recipeFocusFallback?.focus();
  }

  retrofitRows(view) {
    if (!view) return [node('p','No drill is selected.','detail')];
    const { installed, lock, remove } = view;
    const stats = mode => {
      const def = projectMachineDefinition({kind:'drill_t1',retrofit:mode},MACHINES.drill_t1);
      return `${def.powerUse} kW · ${def.outputs.pressure.toFixed(3)} nPa/s raw`;
    };
    if (!installed) return Object.entries(DRILL_RETROFITS).map(([mode,kit]) => {
      const row = node('div',null,'item');
      row.dataset.testid = `drill-retrofit-${mode}`;
      row.dataset.locked = String(Boolean(lock));
      const affordable = this.inventory.canAfford(kit.cost);
      const button = node('button',lock ? 'Locked' : 'Fit kit');
      button.type = 'button';
      button.disabled = Boolean(lock) || !affordable;
      button.addEventListener('click',() => this.actions.retrofitAction(mode));
      const materials = entries(kit.cost).map(([id,n]) => `${nameOf(id)} ${this.inventory.count(id)}/${n}`).join(' · ');
      const condition = lock || (affordable ? '' : 'Missing materials');
      row.append(node('b',kit.label),button,node('p',stats(mode)),node('p',[condition,materials].filter(Boolean).join(' · '),'requirements'));
      return row;
    });
    const kit = DRILL_RETROFITS[installed];
    const row = node('div',null,'item');
    row.dataset.testid = 'drill-retrofit-installed';
    const button = node('button','Remove kit');
    button.type = 'button';
    button.disabled = !remove?.ok;
    button.addEventListener('click',() => this.actions.retrofitAction('remove'));
    const credit = entries(kit.cost).map(([id,n]) => `${n} ${nameOf(id)}`).join(' · ');
    const reason = lock || (remove?.reason === 'output_full' ? `Make room for ${nameOf(remove.item)} first.` : 'Returns the kit materials.');
    row.append(node('b',`${kit.label} fitted`),button,node('p',stats(installed)),node('p',reason,'requirements'),node('p',credit));
    return [row];
  }

  lockerRows({items,used,capacity}) {
    const summary = node('div', null, 'item');
    summary.dataset.testid = 'locker-capacity';
    summary.append(node('b', 'Storage used'), node('strong', `${used} / ${capacity}`, 'amount'));
    const rows = Object.entries(ITEMS).flatMap(([id,item]) => {
      const suit = this.inventory.count(id), stored = items[id] ?? 0;
      if (!suit && !stored) return [];
      const row = node('div', null, 'item');
      row.dataset.testid = `locker-${id}`;
      const name = node('b', null, 'inventory-name');
      name.append(inventoryIcon(id,item), document.createTextNode(item.name));
      const controls = node('div');
      for (const [action,label,enabled] of [['deposit','Store',suit && used<capacity], ['withdraw','Take',stored]]) {
        const button = node('button',label);
        button.type = 'button';
        button.disabled = !enabled;
        button.dataset.testid = `locker-${action}-${id}`;
        button.setAttribute('aria-label', `${label} one ${item.name}`);
        button.addEventListener('click', () => this.actions.lockerTransfer(action,id));
        if (controls.children.length) controls.append(document.createTextNode(' '));
        controls.append(button);
      }
      row.append(name, controls, node('p', `Suit: ${suit} · Locker: ${stored}`));
      return [row];
    });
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
    if (craft && id === 'field-grow-tray') { this.renderGrowTray(detail); return; }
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
    const description = recipe?.desc ?? item.desc ?? (item.kind === 'upgrade'
      ? CRAFT_RECIPES.jetpack_upgrade.desc : PHASE_RESOURCES[itemId]?.desc ?? 'Collected material.');
    info.append(node('p', description, 'build-description'));
    const footer = node('div', null, 'build-footer');
    if (recipe) {
      info.append(this.materialTable(recipe.cost));
      const lock = this.actions.craftLock(id);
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
      stock.append(node('b', count ? 'Carried' : 'Reference only'), node('strong', `×${count}`));
      info.append(stock);
      footer.append(node('p', item.kind === 'consumable' && count > 0 ? 'Use supplies from your quickbar while in the field.' :
        !count ? 'Not carried in your suit.' : 'Available from your suit inventory.'));
      detail.replaceChildren(art, info, footer);
    }
  }

  renderGrowTray(detail) {
    const tray = this.actions.growTrayStatus?.();
    if (!tray) { detail.replaceChildren(); return; }
    const status = `${tray.rations}/${tray.capacity} rations · Grid ${tray.power}%`;
    const [action,label,copy] = !tray.kitClaimed ? ['claim','Claim kit','Claim one ration and one seed per expedition.'] :
      !tray.planted ? ['plant','Plant seed','Plant one seed to grow recurring rations with station power.'] :
      tray.rations ? ['harvest','Harvest ration',`${status} · Stored rations can be collected without power.`] :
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
    const detail = el('build-detail');
    const locks = new Map(STRUCTURE_ORDER.map(id => [id, this.build.lockReason(id)]));
    const firstBuild = this.phase?.stage === 0 && !(this.phase.built?.wind_turbine > 0);
    const scroll = list.scrollTop;
    const focus = document.activeElement;
    const focusedRow = list.contains(focus) ? focus.dataset.testid : null;
    const focusedAction = focus?.id === 'select-structure';
    const id = this.selectedBuild;
    const art = STRUCTURES[id];
    const locked = locks.get(id);
    const makeRow = kind => {
      const struct = STRUCTURES[kind];
      const lock = locks.get(kind);
      const button = node('button', null, 'catalog-row');
      button.type = 'button';
      button.dataset.testid = `build-${kind}`;
      button.dataset.locked = String(Boolean(lock));
      button.setAttribute('aria-pressed', String(kind === id));
      const label = node('span', null, 'catalog-label');
      label.append(node('b', struct.name));
      if (kind === 'wind_turbine' && firstBuild) label.append(node('small', 'First objective'));
      if (lock) label.append(node('small', STAGES[struct.stage]?.name ?? 'Locked'));
      button.append(artImage(kind, 'icon'), label, lock ? hudIcon('lock') : node('span', structurePower(struct)[0], 'catalog-power'));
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
      label.append(node('b', part.label), node('small', cost));
      button.append(hudIcon(button.disabled ? 'lock' : 'build'), label);
      button.addEventListener('click', () => this.actions.habitatPlace(kind));
      return button;
    })] : [];
    list.replaceChildren(...[false, true].flatMap(lockedGroup => {
      const rows = STRUCTURE_ORDER.filter(kind => Boolean(locks.get(kind)) === lockedGroup);
      const group = rows.length ? [node('h3', lockedGroup ? 'Locked' : 'Buildable'), ...rows.map(makeRow)] : [];
      return lockedGroup ? [...habitatRows, ...group] : group;
    }));

    const schematic = node('div', null, 'build-schematic');
    schematic.append(node('span', id === 'wind_turbine' ? 'POWER / 01' : 'STRUCTURE DATA'),
      artImage(id, 'schematic', `${art.name} schematic`), node('small', 'SCHEMATIC'));
    const info = node('div', null, 'build-spec');
    const power = structurePower(art);
    info.append(node('p', art.powerProduce || art.powerProduceDay ? 'Power generation' : 'Surface structure', 'build-kicker'),
      node('h3', art.name), node('p', id === 'wind_turbine' ? 'Generates power day and night.' : art.desc, 'build-description'));
    const grid = node('div', null, 'build-grid');
    grid.append(hudIcon('power'), node('span', power[1]), node('strong', power[0]));
    info.append(grid);
    const effects = describeStructure(id).split('  |  ').filter(part => part && !part.includes('kW'));
    if (effects.length) info.append(node('p', effects.join(' · '), 'detail'));
    const cost = STRUCTURE_COSTS[id];
    info.append(this.materialTable(cost));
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
    detail.replaceChildren(schematic, info, footer);
    list.scrollTop = scroll;
    if (focusedRow) [...list.querySelectorAll('button')].find(row => row.dataset.testid === focusedRow)?.focus({ preventScroll: true });
    if (focusedAction && !select.disabled) select.focus({ preventScroll: true });
  }

}
