import { Vector3 } from 'three';
import { CONTACTS, poseAt, standAt } from './choreography.js';
import { pulse } from './tracks.js';

/** Puts both fighters in the right pose for a moment of the duel. */
export class Duel {
  constructor(pawns) {
    this.pawns = pawns; // { ice, volcano }
    // Ice comes from the left, Volcano from the right.
    pawns.ice.group.rotation.y = Math.PI / 2;
    pawns.volcano.group.rotation.y = -Math.PI / 2;
    for (const pawn of Object.values(pawns)) pawn.group.updateMatrixWorld(true);
    this.setWinner('ice');
  }

  setWinner(army) {
    this.winner = army;
    this.victor = this.pawns[army];
    this.fallen = this.pawns[army === 'ice' ? 'volcano' : 'ice'];
  }

  /** World space to a fighter's own space, for directions and distances. */
  #inner(pawn, vector) {
    return vector.applyQuaternion(pawn.group.quaternion.clone().invert()).divideScalar(pawn.group.scale.x);
  }

  /** How strongly, and how, the attacker's weapon is drawn to its target. */
  contactAt(t) {
    let best = null;
    for (const contact of CONTACTS) {
      const hold = contact.final ? 0.36 : 0.02;
      const weight = pulse(t, contact.t, contact.final ? 0.22 : 0.13, hold, contact.final ? 0.16 : 0.14);
      if (weight > (best?.weight ?? 0)) best = { contact, weight };
    }
    return best;
  }

  target(contact, defender) {
    if (contact.on === 'chest') return defender.chest(0.165, 1.35);
    const [x, y] = contact.spot;
    if (contact.with === 'shield') return defender.shieldPoint(x, y, 0.27);
    return defender.shieldPoint(x, y, 0.108);
  }

  reached(contact, attacker) {
    if (contact.with === 'shield') return attacker.shieldPoint(0, 0, 0);
    return attacker.blade(contact.with === 'point' ? 0.985 : contact.along);
  }

  poseTo(t) {
    const { victor, fallen } = this;
    const pose = { victor: poseAt('victor', t), fallen: poseAt('fallen', t) };
    const touch = this.contactAt(t);
    if (!touch) {
      victor.apply(pose.victor);
      fallen.apply(pose.fallen);
      return null;
    }
    const { contact, weight } = touch;
    const attacker = this[contact.by];
    const defender = contact.by === 'victor' ? fallen : victor;
    defender.apply(pose[contact.by === 'victor' ? 'fallen' : 'victor']);
    attacker.apply(pose[contact.by]);
    // Find the full correction first (a shoulder follows its hand, so look a few times), then blend it in.
    const shift = new Vector3();
    const name = contact.with === 'shield' ? 'shield' : 'sword';
    for (let i = 0; i < 4; i++) {
      shift.add(this.#inner(attacker, this.target(contact, defender).sub(this.reached(contact, attacker))));
      attacker.apply(pose[contact.by], { [name]: shift });
    }
    if (weight < 1) attacker.apply(pose[contact.by], { [name]: shift.multiplyScalar(weight) });
    return touch;
  }

  /** How far the weapon is from its target when they should touch. For tests. */
  missBy(contact) {
    this.poseTo(contact.t);
    const attacker = this[contact.by];
    const defender = contact.by === 'victor' ? this.fallen : this.victor;
    return this.target(contact, defender).distanceTo(this.reached(contact, attacker));
  }

  /** Both at rest, `apart` metres from the middle. */
  stand(t, apart = 1.25) {
    this.pawns.ice.apply(standAt(t, -apart));
    this.pawns.volcano.apply(standAt(t + 1.7, -apart));
  }
}
