/** Cuántas tareas corren a la vez; las demás esperan en orden. */
export class Turnos {
  readonly #total: number;
  #libres: number;
  readonly #cola: (() => void)[] = [];
  constructor(total: number) {
    this.#total = total;
    this.#libres = total;
  }
  async usar<T>(fn: () => Promise<T>): Promise<T> {
    if (this.#libres > 0) this.#libres--;
    else await new Promise<void>((ok) => this.#cola.push(ok));
    try {
      return await fn();
    } finally {
      const siguiente = this.#cola.shift();
      if (siguiente) siguiente();
      else this.#libres++;
    }
  }
  get ocioso(): boolean {
    return this.#libres === this.#total;
  }
}
