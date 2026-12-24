import { Quaternion, Vector3 } from 'three';

const UP = new Vector3(0, 1, 0);

/**
 * One side of a fight. It works on the object core gave us, whether that is one
 * of our characters or a plain shape, and can always put it back as it was.
 */
export class Actor {
  constructor({ object, color }, character) {
    this.object = object;
    this.character = character ?? null;
    this.scale = character?.scale ?? 0.5;
    this.home = {
      position: object.position.clone(),
      quaternion: object.quaternion.clone(),
      scale: object.scale.clone(),
      visible: object.visible,
    };
    this.homeYaw = color === 'w' ? Math.PI : 0; // white faces -z, black +z
    this.position = object.position.clone();
    this.yaw = this.homeYaw;
    this.size = 1;
    this.tip = 0; // plain shapes fall over by tipping
    this.tipAxis = new Vector3(1, 0, 0);
  }

  play(clip, options) {
    this.character?.play(clip, options);
  }

  apply() {
    const { object, home } = this;
    object.position.copy(this.position);
    object.quaternion.setFromAxisAngle(UP, this.yaw - this.homeYaw).multiply(home.quaternion);
    if (this.tip) object.quaternion.premultiply(new Quaternion().setFromAxisAngle(this.tipAxis, this.tip));
    object.scale.copy(home.scale).multiplyScalar(this.size);
  }

  /** Undo everything the fight did to this object, optionally on another square. */
  restore(position = this.home.position) {
    const { object, home } = this;
    object.position.copy(position);
    object.quaternion.copy(home.quaternion);
    object.scale.copy(home.scale);
    object.visible = home.visible;
    this.character?.rest();
  }
}
