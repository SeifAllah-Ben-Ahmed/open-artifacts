/**
 * What was sent where: `<home>/send/<artifact id>.json`, a record per target and part (`SendRecord`). It says which
 * draft or document a later send replaces, and fills the form in. Kept here and not in the artifact's folder, which is
 * packed, shared and synced. It outlives a move to the trash (a restored artifact still updates its draft) and goes
 * when the artifact is gone for good, or with its target.
 */

import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ARTIFACT_ID, type SendRecord } from '@openartifactsai/protocol';
import { files, readJson, writeJson } from '../paths.ts';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const usable = (value: unknown): value is SendRecord =>
  isRecord(value) && typeof value.to === 'string' && isRecord(value.remote) && typeof value.remote.id === 'string' && typeof value.title === 'string' && isRecord(value.fields) && typeof value.at === 'string';

export class SendRecords {
  readonly #dir: () => string;

  constructor(dir?: string) {
    this.#dir = () => dir ?? files.sendRecords();
  }

  #file(artifact: string): string {
    if (!ARTIFACT_ID.test(artifact)) throw new TypeError(`Not an artifact id: ${artifact}`);
    return join(this.#dir(), `${artifact}.json`);
  }

  list(artifact: string): SendRecord[] {
    const read = readJson<unknown>(this.#file(artifact), null);
    return isRecord(read) && Array.isArray(read.records) ? read.records.filter(usable) : [];
  }

  /**
   * The last send of one part (none: the whole, whose one part is `only` when it has no other) to one target. A part
   * that was the whole when it was sent is found too, and so is one that is the whole by now.
   */
  get(artifact: string, to: string, tab?: string, only?: string): SendRecord | undefined {
    const sent = this.list(artifact).filter((record) => record.to === to);
    const same = sent.find((record) => record.tab === tab);
    if (same) return same;
    return tab === undefined ? (only === undefined ? undefined : sent.find((record) => record.tab === only)) : sent.find((record) => record.tab === undefined && record.only === tab);
  }

  /** Keeps what was sent: one record per target and part, and one per document there. */
  put(artifact: string, record: SendRecord): void {
    const replaced = (other: SendRecord): boolean => other.to === record.to && (other.tab === record.tab || (!!record.remote.id && other.remote.id === record.remote.id));
    this.#write(artifact, [...this.list(artifact).filter((other) => !replaced(other)), record]);
  }

  #write(artifact: string, records: SendRecord[]): void {
    if (records.length) writeJson(this.#file(artifact), { records }, 0o600);
    else this.forget(artifact);
  }

  /** The artifact is gone for good. */
  forget(artifact: string): void {
    rmSync(this.#file(artifact), { force: true });
  }

  /** A target is gone, or is another service now: what was sent to it means nothing any more. */
  forgetTarget(to: string): void {
    for (const artifact of this.#artifacts()) {
      const records = this.list(artifact);
      const left = records.filter((record) => record.to !== to);
      if (left.length !== records.length) this.#write(artifact, left);
    }
  }

  /** Takes out the records of artifacts that are neither in the library nor in its trash. */
  prune(known: (artifact: string) => boolean): void {
    for (const artifact of this.#artifacts()) if (!known(artifact)) this.forget(artifact);
  }

  #artifacts(): string[] {
    try {
      return readdirSync(this.#dir()).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -'.json'.length)).filter((id) => ARTIFACT_ID.test(id));
    } catch {
      return [];
    }
  }
}
