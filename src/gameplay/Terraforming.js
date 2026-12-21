import { projectMachineDefinition } from './MachineRetrofits.js';
import { BALANCE, FIELD_JOBS, MACHINES, METRICS, STAGES, clamp01, machineUnlocked } from './TerraformBalance.js';
import { factorForLoad, hasPriorityAllocation } from './GridPriorityRuntime.js';
export { METRICS, STAGES };

const blank = () => Object.fromEntries(METRICS.map((key) => [key, 0]));
const prior = STAGES.map((_, index) => Object.assign({}, ...STAGES.slice(0, index).map((p) => p.gate)));
const requireNumber = (n) => typeof n === 'number' && Number.isFinite(n);
const limit = (n, low, high) => requireNumber(n) ? Math.max(low, Math.min(high, n)) : low;

/** Drives physical gates from measured production, not a weighted-average score. */
export class Terraforming {
  constructor(bus, buildSystem, environment, water, props, inventory = null, options = {}) {
    Object.assign(this, { bus, buildSystem, environment, water, props, inventory, options });
    this.priority = 44;
    this.reset();
  }

  reset() {
    this.values = blank();
    this.rates = blank();
    this.counts = {};
    this.fieldCountsSampled = false;
    this.stage = 0;
    this.ti = 0;
    this.surveyDone = false;
    this.fieldJobsDone = [];
    this.emitTimer = 0;
    this.lastAudioT = -1;
    this.inactive = false;
    this.applyVisuals();
  }

  // Visible progress is earned against the slowest required metric.
  phaseProgress() {
    const gate = STAGES[this.stage].gate;
    if (!gate) return 1;
    return Math.min(...Object.keys(gate).map((key) =>
      clamp01((this.values[key] - (prior[this.stage][key] ?? 0)) / (gate[key] - (prior[this.stage][key] ?? 0)))));
  }

  supplySurvey() {
    const survey = STAGES[this.stage].survey;
    if (!survey || this.surveyDone || this.phaseProgress() < BALANCE.surveyStartsAt || !this.inventory) return false;
    if (!this.inventory.pay({ [survey.item]: survey.amount })) return false;
    this.surveyDone = true;
    this.bus.emit('terraform:survey', this.stage);
    this.publish();
    return true;
  }

  #fieldJob() {
    const progress = this.phaseProgress();
    const jobs = FIELD_JOBS[this.stage];
    const incomplete = jobs.map((job, index) => ({ job, index })).filter(({ index }) => !this.fieldJobsDone.includes(index));
    const current = incomplete.findLast(({ job }) => progress >= job.at) ?? incomplete[0];
    if (!current) return null;
    const { job, index } = current;
    const position = this.options.getPlayerPosition?.();
    const daylight = this.options.getDaylight?.();
    const power = this.buildSystem.power.factor;
    const steps = [];
    let ready = progress >= job.at;
    if (!ready) steps.push(`Available at ${Math.round(job.at * 100)}% phase progress.`);
    function check(condition, label) {
      if (!condition) { ready = false; steps.push(label); }
    }
    if (job.zone) {
      const [x, z] = job.zone;
      const dx = x - (position?.x ?? 0);
      const dz = z - (position?.z ?? 0);
      const distance = Math.hypot(dx, dz);
      const heading = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][(Math.round(Math.atan2(dx, -dz) * 4 / Math.PI) + 8) % 8];
      check(position && distance <= BALANCE.fieldZoneRadius, `Visit sector ${x}, ${z} (${Math.ceil(distance)} m ${heading}).`);
    }
    const requirePoweredOutpost = job.nearby === 'oxygen_outpost' && this.options.requirePoweredFieldRefill?.() === true;
    if (job.nearby) {
      const checkRadius = BALANCE.survival.outpostRadius;
      const nearby = position ? this.buildSystem.buildings.filter(b => b.kind === job.nearby &&
        Math.hypot(b.x - position.x, b.z - position.z) <= checkRadius) : [];
      const guidance = this.options.localFieldDetails?.()
        ? `Move within ${checkRadius} m of an Oxygen Outpost for this check.`
        : 'Approach an Oxygen Outpost.';
      check(nearby.length > 0, guidance);
      if (requirePoweredOutpost && nearby.length) {
        // Use the same delivered-load factor and threshold as suit refill, but keep the assignment's 7 m check.
        check(nearby.some(b => machineUnlocked(b.kind, this.stage) &&
          factorForLoad(this.buildSystem.power, b) >= BALANCE.power.outpostMinFactor), 'Field job requirements not yet met.');
      }
    }
    if (job.power !== undefined && !requirePoweredOutpost && !(power >= job.power)) {
      const minimum = Math.round(job.power * 100);
      let guidance = `Supply at least ${minimum}% grid power.`;
      if (!job.nearby && Number.isFinite(power) && this.options.showFieldGridReading?.()) {
        const shown = Number((power * 100).toFixed(1));
        guidance = shown < minimum ? `Grid power: ${shown}%; need at least ${minimum}%.` : `Grid power is below ${minimum}%.`;
      }
      check(false, guidance);
    }
    if (job.daylight !== undefined) check(daylight >= job.daylight, this.options.localFieldDetails?.()
      ? 'Try again around 12:00 on the field clock for full daylight.'
      : 'Run the check in full daylight.');
    if (job.darkness !== undefined) check(daylight <= job.darkness, 'Run the check at night.');
    if (job.noActiveSolar && daylight <= job.darkness && this.options.requireNoActiveSolarField?.() === true) {
      check(!this.buildSystem.hasActiveSolarOutput(daylight), 'Wait until solar panels stop generating.');
    }
    let generatorProgress = null;
    if (job.generators) {
      const total = this.buildSystem.buildings.filter(({ kind }) => machineUnlocked(kind, this.stage) && MACHINES[kind].powerProduce > 0).length;
      if (this.options.localFieldDetails?.()) generatorProgress = `Generators installed: ${total}/${job.generators}.`;
      check(total >= job.generators, generatorProgress ? null : `Install ${job.generators} generators that work through the night.`);
    }
    for (const [kind, n] of Object.entries(job.needs ?? {})) {
      const installed = this.counts[kind] ?? 0;
      if (installed >= n) continue;
      const name = this.fieldCountsSampled ? this.options.fieldMachineName?.(kind) : null;
      check(false, name ? `${name} installed: ${installed}/${n}.` : `Install ${n} ${kind.replaceAll('_', ' ')}.`);
    }
    if (job.deposit && !this.inventory?.canAfford(job.deposit)) {
      const required = Object.entries(job.deposit);
      const shortfalls = required.flatMap(([id, needed]) => {
        const carried = this.inventory?.count?.(id);
        if (!Number.isFinite(carried) || carried >= needed) return [];
        const name = this.options.fieldDepositName?.(id);
        return name ? [`${name} carried: ${carried}/${needed}.`] : [];
      });
      check(false, shortfalls.length ? shortfalls.join(' ') : `Bring ${required.map(([id, n]) => `${n} ${id}`).join(', ')}.`);
    }
    const protectedReward = this.options.protectFieldRewards?.() === true;
    const fit = ready && protectedReward ? this.inventory?.exchange({ debit: job.deposit, credit: job.reward }, { dryRun: true }) : null;
    const rewardFull = fit?.reason === 'output_full' ? fit.item : undefined;
    if (rewardFull) ready = false;
    const detail = [generatorProgress, ...steps, ready && 'Ready to log the assignment.'].filter(Boolean).join(' ');
    return { index, job, protectedReward, report: { title: job.title, rewardFull, detail,
      progress: incomplete.length ? (jobs.length - incomplete.length) / jobs.length : 1,
      ready, reward: { ...job.reward }, zone: job.zone ?? null,
      ...(job.deposit ? { deposit: { ...job.deposit } } : {}),
    } };
  }

  completeFieldJob(onFull) {
    const field = this.#fieldJob();
    if (!field || !this.inventory || this.inactive) return false;
    if (field.report.rewardFull) onFull?.(field.report.rewardFull);
    if (!field.report.ready) return false;
    if (field.protectedReward) {
      const exchange = this.inventory.exchange({ debit: field.job.deposit, credit: field.job.reward });
      if (!exchange.ok) {
        if (exchange.reason === 'output_full') onFull?.(exchange.item);
        return false;
      }
    } else if (field.job.deposit && !this.inventory.pay(field.job.deposit)) return false;
    this.fieldJobsDone.push(field.index);
    if (!field.protectedReward) this.inventory.refund(field.job.reward);
    const phase = STAGES[this.stage];
    for (const [key, limit] of Object.entries(phase.gate)) {
      if (this.rates[key] <= 0) continue;
      const amount = (limit - (prior[this.stage][key] ?? 0)) * field.job.credit;
      this.values[key] = Math.min(limit, this.values[key] + amount);
    }
    this.bus.emit('toast', `${field.job.title} complete. Supplies and calibration credit received.`);
    this.publish();
    return true;
  }

  update(dt) {
    if (!Number.isFinite(dt) || dt < 0) return;
    const phase = STAGES[this.stage];
    if (!phase.gate) { this.updateHud(dt); return; }
    const counts = this.counts;
    const rates = this.rates;
    for (const kind in counts) counts[kind] = 0;
    for (const key of METRICS) rates[key] = 0;
    const power = this.buildSystem.power;
    const powerFactor = this.inactive ? 0 : clamp01(power.factor);
    const dispatch = hasPriorityAllocation(power);
    const researchFactor = this.options.expeditions?.acceleration(this.stage) ?? 1;
    for (const building of this.buildSystem.buildings) {
      const { kind } = building;
      if (!machineUnlocked(kind, this.stage)) continue;
      counts[kind] = (counts[kind] ?? 0) + 1;
      const { outputs } = projectMachineDefinition(building, MACHINES[kind]);
      const delivered = dispatch ? (this.inactive ? 0 : clamp01(factorForLoad(power,building))) : 1;
      for (const key in outputs) rates[key] += outputs[key] * delivered;
    }
    this.fieldCountsSampled = true;
    for (const key of METRICS) {
      if (!(key in phase.gate) || this.values[key] >= phase.gate[key]) { rates[key] = 0; continue; }
      // Apply shortage to generation first, so reserve machinery can recover a small brownout.
      rates[key] = Math.min(dispatch ? rates[key] : rates[key] * powerFactor, phase.ceiling[key]) * researchFactor;
      this.values[key] = Math.min(phase.gate[key], this.values[key] + rates[key] * dt);
    }
    const hasMachines = Object.entries(phase.machines).every(([kind, n]) => (counts[kind] ?? 0) >= n);
    const hasMetrics = Object.entries(phase.gate).every(([key, amount]) => this.values[key] >= amount);
    const expeditionQualified = this.options.expeditions?.qualifies(this.stage) ?? true;
    if (hasMachines && hasMetrics && powerFactor > 0 && (!phase.survey || this.surveyDone) && expeditionQualified) {
      this.stage++;
      this.surveyDone = false;
      this.fieldJobsDone = [];
      this.applyVisuals();
      this.bus.emit('terraform:stage', { stage: this.stage, name: STAGES[this.stage].name });
      this.bus.emit('audio:stageup');
      this.publish();
    }
    this.updateHud(dt);
  }

  updateHud(dt) {
    this.emitTimer += dt;
    if (this.emitTimer >= BALANCE.hudInterval) {
      this.emitTimer = 0;
      this.publish();
    }
  }

  publish() {
    const phase = STAGES[this.stage];
    const next = STAGES[this.stage + 1];
    const nextProgress = this.phaseProgress();
    this.ti = next ? (this.stage + nextProgress) / (STAGES.length - 1) : 1;
    this.bus.emit('terraform:stats', {
      ti: this.ti, tiPercent: this.ti * 100, values: { ...this.values },
      rates: next ? { ...this.rates } : blank(), stage: this.stage, stageName: phase.name,
      nextStage: next?.name ?? null, nextProgress, goal: phase.goal,
      thresholds: phase.gate, requiredMachines: phase.machines, built: { ...this.counts },
      expeditionQualified: this.options.expeditions?.qualifies(this.stage) ?? true,
      fieldAssignments: { logged: this.fieldJobsDone.length, total: FIELD_JOBS[this.stage].length },
      fieldJob: this.#fieldJob()?.report ?? null, inactive: this.inactive, survey: phase.survey, surveyDone: this.surveyDone, surveyReady: nextProgress >= BALANCE.surveyStartsAt,
    });
  }

  applyVisuals({ instant = false } = {}) {
    const phase = STAGES[this.stage];
    this.environment.setTerraformTarget(phase.sky, phase.flora);
    this.environment.setCloudTarget(phase.cloud);
    this.water.setTarget(phase.lake);
    this.props.setFloraTarget(phase.flora);
    if (instant) {
      this.water.setLevelInstant?.(phase.lake);
      this.environment.setTerraformInstant?.(phase.sky, phase.flora, phase.cloud);
      this.props.setFloraInstant?.(phase.flora);
    }
    if (phase.sky !== this.lastAudioT) {
      this.lastAudioT = phase.sky;
      this.bus.emit('terraform:change', phase.sky);
    }
  }

  serialize() {
    return { schema: 1, values: { ...this.values }, stage: this.stage, surveyDone: this.surveyDone, fieldJobsDone: [...this.fieldJobsDone] };
  }

  restore(data) {
    this.reset();
    if (data && typeof data === 'object') {
      const values = data.values && typeof data.values === 'object' ? data.values : data;
      if (data.schema === 1) {
        const reportedStage = limit(Math.floor(data.stage), 0, STAGES.length - 1);
        // A newer save must still satisfy every physical gate it claims to have passed.
        for (let i = 0; i < reportedStage; i++) {
          if (!Object.entries(STAGES[i].gate).every(([key, n]) => requireNumber(values[key]) && values[key] >= n)) break;
          this.stage++;
        }
        for (const key of METRICS) {
          const low = prior[this.stage][key] ?? 0;
          const high = STAGES[this.stage].gate?.[key] ?? low;
          this.values[key] = limit(values[key], low, high);
        }
        this.surveyDone = this.stage === reportedStage && Boolean(STAGES[this.stage].survey) && data.surveyDone === true
          && this.phaseProgress() >= BALANCE.surveyStartsAt;
        if (this.stage === reportedStage && Array.isArray(data.fieldJobsDone)) {
          this.fieldJobsDone = [...new Set(data.fieldJobsDone.filter((index) => Number.isInteger(index) &&
            index >= 0 && index < FIELD_JOBS[this.stage].length && this.phaseProgress() >= FIELD_JOBS[this.stage][index].at))];
        }
      } else if (values && typeof values === 'object') {
        // Old saves had no water and could overproduce any metric in 200 s.
        // Preserve proportional pressure/heat credit, not legacy tier claims or pre-water biomass.
        for (const [key, gate] of Object.entries(STAGES[0].gate)) {
          const old = Number(values[key]);
          this.values[key] = limit(old, 0, BALANCE.legacy.cap) / BALANCE.legacy.cap * gate * BALANCE.legacy.maximumFirstGateCredit;
        }
      }
    }
    this.applyVisuals({ instant: true });
    this.publish();
  }
}
