/**
 * Small data-oriented ECS. Components are stored by constructor and entity id;
 * systems run in stable priority order. Three.js objects remain presentation data,
 * not the identity of an entity.
 */
export class World {
  #nextEntity = 1;
  #alive = new Set();
  #components = new Map();
  #systems = [];
  #systemOrder = 0;

  createEntity() {
    const id = this.#nextEntity++;
    this.#alive.add(id);
    return id;
  }

  destroyEntity(entity) {
    if (!this.#alive.delete(entity)) return false;
    for (const store of this.#components.values()) store.delete(entity);
    return true;
  }

  isAlive(entity) { return this.#alive.has(entity); }
  get entityCount() { return this.#alive.size; }

  add(entity, component) {
    this.#assertAlive(entity);
    if (component == null || component.constructor === Object) {
      throw new TypeError('ECS components must be class instances.');
    }
    const type = component.constructor;
    let store = this.#components.get(type);
    if (!store) this.#components.set(type, store = new Map());
    store.set(entity, component);
    return component;
  }

  get(entity, ComponentType) {
    return this.#components.get(ComponentType)?.get(entity);
  }

  has(entity, ComponentType) {
    return this.#components.get(ComponentType)?.has(entity) ?? false;
  }

  remove(entity, ComponentType) {
    return this.#components.get(ComponentType)?.delete(entity) ?? false;
  }

  *query(...types) {
    if (types.length === 0) {
      for (const id of this.#alive) yield [id];
      return;
    }
    const stores = types.map((type) => this.#components.get(type));
    if (stores.some((store) => !store || store.size === 0)) return;
    let smallest = stores[0];
    for (const store of stores) if (store.size < smallest.size) smallest = store;
    for (const entity of smallest.keys()) {
      if (stores.every((store) => store.has(entity))) {
        yield [entity, ...stores.map((store) => store.get(entity))];
      }
    }
  }

  addSystem(system, priority = 0) {
    if (typeof system?.update !== 'function') throw new TypeError('A system must expose update(world, dt).');
    const entry = { system, priority, order: this.#systemOrder++ };
    this.#systems.push(entry);
    this.#systems.sort((a, b) => a.priority - b.priority || a.order - b.order);
    return () => {
      const index = this.#systems.indexOf(entry);
      if (index !== -1) this.#systems.splice(index, 1);
    };
  }

  update(dt) {
    for (const { system } of this.#systems) system.update(this, dt);
  }

  clear() {
    this.#alive.clear();
    this.#components.clear();
    this.#systems.length = 0;
  }

  #assertAlive(entity) {
    if (!this.#alive.has(entity)) throw new Error(`Entity ${entity} is not alive.`);
  }
}

export class Transform {
  constructor(position, rotation, scale) {
    this.position = position;
    this.rotation = rotation;
    this.scale = scale;
  }
}

export class Renderable {
  constructor(object3D) {
    if (!object3D?.isObject3D) throw new TypeError('Renderable expects a THREE.Object3D.');
    this.object3D = object3D;
  }
}

export class TransformSyncSystem {
  update(world) {
    for (const [, transform, renderable] of world.query(Transform, Renderable)) {
      const object = renderable.object3D;
      object.position.copy(transform.position);
      object.quaternion.copy(transform.rotation);
      object.scale.copy(transform.scale);
    }
  }
}