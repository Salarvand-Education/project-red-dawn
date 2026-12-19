import { Environment } from './Environment.js';

// Palette only: weather, day length and simulation remain the solo defaults.
const ICE_SKY = Object.freeze({
  skyTop: '#354d74', skyHorizon: '#89b4c5', skyBottom: '#4d7389', fog: '#91afbd',
  sun: '#e2ecff', hemiSky: '#c5e6ff', hemiGround: '#566a83', dust: '#cce8f8',
});

export class VesperEnvironment extends Environment {
  constructor(scene, bus) {
    super(scene, bus);
    for (const [id, color] of Object.entries(ICE_SKY)) this._barren[id].set(color);
    this._nightSky.set('#253348');
    this._nightHorizon.set('#4f6980');
    this._nightGround.set('#314753');
    this._nightHemiGround.set('#526a7e');
    this._applyTerraform();
  }
}
