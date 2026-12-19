import { BALANCE, EXPEDITIONS, EXPEDITION_SITES, MACHINES, clamp01, machineUnlocked } from './TerraformBalance.js';

const routes = new Map(EXPEDITIONS.map(route => [route.id, route]));
const sites = new Map(EXPEDITION_SITES.map(site => [site.id, site]));
const initial = () => ({ step: 0, elapsed: 0, running: false });
const pointDistance = (a, b) => a ? Math.hypot(a.x - b.x, a.z - b.z) : Infinity;
const words = (name) => name.split('_').map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
const amounts = (items) => Object.entries(items).map(([key, n]) => `${n} ${words(key)}`).join(', ');

/** Stores route progress. Only perform() pays costs, completes phases, or awards stock. */
export class ExpeditionManager {
  constructor(bus, deps) {
    Object.assign(this, { bus, deps });
    this.priority = 43;
    this.reset();
    this.bus.on('terraform:stage', ({ stage }) => this.closeEarlierOperations(stage));
  }

  reset() {
    this.active = null;
    this.progress = new Map();
    this.elapsed = 0;
    this.perks = { generator: {}, demand: {}, mining: 0, oxygen: 0, outpost: 0, health: 0 };
  }

  current() {
    const route = routes.get(this.active);
    if (!route || route.stage !== this.deps.getStage()) return null;
    const record = this.progress.get(route.id);
    if (!record || record.step >= route.steps.length) return null;
    return { route, record, step: route.steps[record.step] };
  }

  start(id) {
    const route = routes.get(id);
    if (!route || route.stage !== this.deps.getStage() || this.isComplete(route)) return false;
    if (!this.progress.has(id)) this.progress.set(id, initial());
    this.active = id;
    this.publish();
    return true;
  }

  isComplete(route) { return this.progress.get(route.id)?.step === route.steps.length; }

  qualifyCount(stage) { return EXPEDITIONS.filter(route => route.stage === stage && this.isComplete(route)).length; }

  qualifies(stage) {
    const available = EXPEDITIONS.some(route => route.stage === stage);
    return !available || this.qualifyCount(stage) > 0;
  }

  acceleration(stage) {
    const n = this.qualifyCount(stage);
    // A completed study improves planetary uptake; it never manufactures the required outputs.
    return 1 + (n > 0 ? BALANCE.expedition.primaryAcceleration : 0) + (n > 1 ? BALANCE.expedition.secondAcceleration : 0);
  }

  #addPerk(perk) {
    for (const [kind, bonus] of Object.entries(perk?.generator ?? {})) this.perks.generator[kind] = (this.perks.generator[kind] ?? 0) + bonus;
    for (const [kind, bonus] of Object.entries(perk?.demand ?? {})) this.perks.demand[kind] = (this.perks.demand[kind] ?? 0) + bonus;
    for (const id of ['mining','oxygen','outpost','health']) this.perks[id] += perk?.[id] ?? 0;
  }

  #checks(route, step, { positioning = true, weather = true } = {}) {
    const { getPlayerPosition, getDaylight, getVitals, buildSystem, inventory } = this.deps;
    const site = sites.get(step.site);
    const checks = [];
    const add = (id, ok, label) => checks.push({ id, ok: Boolean(ok), label });
    if (positioning) {
      const p = getPlayerPosition();
      add('range', pointDistance(p, site) <= Math.min(site.radius, BALANCE.expedition.interactRadius), `Reach ${site.title}`);
      const minimum = step.oxygen ?? BALANCE.expedition.minimumOxygen;
      add('oxygen', getVitals().oxygen >= minimum, `Suit oxygen ≥ ${minimum}%`);
    }
    if (step.cost) add('stock', inventory.canAfford(step.cost), `Carry ${amounts(step.cost)}`);
    if (step.local) {
      for (const [kind, count] of Object.entries(step.local)) {
        const flag = machineUnlocked(kind, route.stage) && Object.hasOwn(MACHINES, kind);
        const built = flag ? buildSystem.buildings.filter(b => b.kind === kind && pointDistance(b, site) <= site.radius).length : 0;
        add(`local-${kind}`, built >= count, `${built}/${count} ${words(kind)} inside the site`);
      }
    }
    if (step.grid !== undefined) add('power', buildSystem.power.factor >= step.grid, `Grid ≥ ${Math.round(step.grid * 100)}%`);
    if (weather && step.darkness !== undefined) add('darkness', getDaylight() <= step.darkness, 'Log the test after dusk');
    return checks;
  }

  #assessment(entry) {
    const { route, record, step } = entry;
    const position = this.deps.getPlayerPosition();
    const site = sites.get(step.site);
    const checks = this.#checks(route, step, { positioning: true, weather: false });
    const ready = checks.every(check => check.ok) && (!record.running || (record.elapsed >= step.seconds));
    const angle = Math.atan2(site.x - (position?.x ?? 0), -(site.z - (position?.z ?? 0)));
    const heading = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][(Math.round(angle * 4 / Math.PI) + 8) % 8];
    const reportChecks = step.kind === 'commission' && record.running && record.elapsed < step.seconds
      ? [...checks, ...this.#checks(route, step, { positioning: false }).filter(c => c.id === 'darkness')] : checks;
    return { kind: step.kind, title: step.title, detail: step.detail, site: { ...site },
      distance: pointDistance(position, site), heading, ready, choices: step.options ? step.options.map(option => ({ ...option })) : [],
      checks: reportChecks, progress: step.seconds ? clamp01(record.elapsed / step.seconds) : 0,
      running: record.running, seconds: step.seconds ?? null, elapsed: record.elapsed,
      actionLabel: step.kind === 'commission' ? (record.running ? 'Verify test result' : 'Begin live test') :
        step.kind === 'supply' ? 'Deliver supplies' : step.kind === 'infrastructure' ? 'Verify local build' : 'Log survey',
    };
  }

  status() {
    const stage = this.deps.getStage();
    const entry = this.current();
    const current = entry ? { id: entry.route.id, title: entry.route.title, summary: entry.route.summary,
      stepIndex: entry.record.step, totalSteps: entry.route.steps.length, step: this.#assessment(entry),
      reward: { ...entry.route.reward }, perk: entry.route.perk?.label ?? null, steps: entry.route.steps.map(({ kind, title }, index) => ({ kind, title, done: index < entry.record.step })),
    } : null;
    return { current, stage, qualifies: this.qualifies(stage), acceleration: this.acceleration(stage),
      available: EXPEDITIONS.filter(route => route.stage === stage && !this.isComplete(route))
        .map(({ id, title, summary, steps, reward, perk }) => ({ id, title, summary, perk: perk?.label ?? null, reward: { ...reward }, stepIndex: this.progress.get(id)?.step ?? 0, totalSteps: steps.length })),
      completed: EXPEDITIONS.filter(route => this.isComplete(route)).map(route => route.id),
    };
  }

  siteStates() {
    const stage = this.deps.getStage();
    const entry = this.current();
    return EXPEDITION_SITES.map(site => {
      const related = EXPEDITIONS.filter(route => route.steps.some(step => step.site === site.id));
      let state = 'locked';
      if (related.some(route => this.isComplete(route))) state = 'complete';
      else if (entry?.step.site === site.id) state = 'active';
      else if (related.some(route => route.stage === stage)) state = 'available';
      return { id: site.id, state };
    });
  }

  closeEarlierOperations(stage) {
    let returned = false;
    for (const [id, record] of this.progress) {
      const route = routes.get(id);
      if (route.stage >= stage || this.isComplete(route)) continue;
      // Never strand paid supplies if the chosen route qualifies the stage
      // before the player finishes the alternate. Installed machines remain theirs.
      for (const step of route.steps.slice(0, record.step)) {
        if (step.cost) { this.deps.inventory.refund(step.cost); returned = true; }
      }
      this.progress.delete(id);
      if (this.active === id) this.active = null;
    }
    if (returned) this.bus.emit('toast', 'Supplies for the unfinished alternative were returned to your inventory.');
    this.publish();
  }

  publish() { this.bus.emit('expedition:status', this.status()); }

  perform(choiceId) {
    const entry = this.current();
    if (!entry || !this.#assessment(entry).ready) return false;
    const { route, record, step } = entry;
    if (step.options && choiceId !== step.correct) {
      if (step.options.some(choice => choice.id === choiceId)) this.bus.emit('toast', 'That setting does not explain the readings. Review the observations and try again.');
      return false;
    }
    if (!step.options && choiceId !== undefined) return false;
    if (step.cost && !this.deps.inventory.pay(step.cost)) return false;
    if (step.kind === 'commission' && !record.running) {
      record.running = true;
      record.elapsed = 0;
      this.bus.emit('toast', 'Commissioning started. You can work on another task during the test.');
    } else {
      record.step++;
      record.running = false;
      record.elapsed = 0;
      if (this.isComplete(route)) {
        this.active = null;
        this.#addPerk(route.perk);
        this.deps.inventory.refund(route.reward);
        this.bus.emit('expedition:completed', { id: route.id, stage: route.stage, reward: { ...route.reward }, acceleration: this.acceleration(route.stage) });
        this.bus.emit('toast', `${route.title} complete. ${route.perk?.label ?? 'Production boost awarded'}.`);
        this.bus.emit('audio:stageup');
      }
    }
    this.publish();
    return true;
  }

  update(dt) {
    if (!Number.isFinite(dt) || dt < 0) return;
    const stage = this.deps.getStage();
    // Commissioning tests may run concurrently across the two selected sites.
    for (const [id, record] of this.progress) {
      const route = routes.get(id);
      const step = route?.steps[record.step];
      if (route?.stage !== stage || !record.running || !step?.seconds || record.elapsed >= step.seconds) continue;
      const checks = this.#checks(route, step, { positioning: false });
      if (checks.every(check => check.ok)) record.elapsed = Math.min(step.seconds, record.elapsed + dt);
    }
    this.elapsed += dt;
    if (this.elapsed >= BALANCE.hudInterval) { this.elapsed = 0; this.publish(); }
  }

  serialize() { return { schema: 1, active: this.active, progress: Object.fromEntries([...this.progress].map(([id, record]) => [id, { ...record }])) }; }

  restore(data) {
    this.reset();
    if (data?.schema !== 1 || !data.progress || typeof data.progress !== 'object') return;
    const stage = this.deps.getStage();
    for (const [id, input] of Object.entries(data.progress)) {
      const route = routes.get(id);
      if (!route || route.stage > stage || !Number.isInteger(input?.step) || input.step < 0 || input.step > route.steps.length) continue;
      const def = route.steps[input.step];
      const running = def?.kind === 'commission' && input.running === true;
      const elapsed = running && Number.isFinite(input.elapsed) ? Math.max(0, Math.min(input.elapsed, def.seconds)) : 0;
      this.progress.set(id, { step: input.step, elapsed, running });
      if (this.isComplete(route)) this.#addPerk(route.perk);
    }
    const selected = routes.get(data.active);
    if (selected?.stage === stage && this.progress.has(selected.id) && !this.isComplete(selected)) this.active = selected.id;
  }
}
