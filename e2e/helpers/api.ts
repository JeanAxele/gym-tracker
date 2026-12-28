import type { APIRequestContext } from '@playwright/test';
import { baseUrl, credentials, TEST_PREFIX } from './env';

export interface ApiSet {
  id: number;
  reps: number | null;
  weight_kg: number | null;
  duration_seconds: number | null;
  distance_meters: number | null;
  order_index?: number;
}
export interface ApiWorkoutExercise {
  id: number;
  exercise: { id: number; name: string };
  sets: ApiSet[];
}
export interface ApiWorkout {
  id: number;
  name: string;
  date: string;
  ended_at: string | null;
  exercises?: ApiWorkoutExercise[];
}
export interface ApiTemplate {
  id: number;
  name: string;
}

export interface ApiExercise {
  id: number;
  name: string;
  is_global: boolean;
  primary_tracking_type: string;
}

interface Envelope<T> {
  success: boolean;
  data: T;
  error: string | null;
}

/** Thin REST client used to verify server state and to clean up test data. */
export class ApiClient {
  private token: string | undefined;

  constructor(private readonly request: APIRequestContext) {}

  private async call<T>(method: 'get' | 'post' | 'delete', path: string, data?: unknown): Promise<T> {
    const response = await this.request.fetch(`${baseUrl()}/api${path}`, {
      method,
      data,
      headers: this.token ? { Authorization: `Bearer ${this.token}` } : undefined,
    });
    const text = await response.text();
    let body: Envelope<T> | undefined;
    try {
      body = JSON.parse(text) as Envelope<T>;
    } catch {
      /* non JSON body */
    }
    if (!response.ok() || !body?.success) {
      throw new Error(`${method.toUpperCase()} /api${path} -> ${response.status()} ${body?.error ?? text.slice(0, 200)}`);
    }
    return body.data;
  }

  async login(): Promise<this> {
    const { email, password } = credentials();
    const data = await this.call<{ access_token: string }>('post', '/auth/login', { email, password });
    this.token = data.access_token;
    return this;
  }

  listWorkouts(): Promise<ApiWorkout[]> {
    return this.call<ApiWorkout[]>('get', '/workouts');
  }

  getWorkout(id: number): Promise<ApiWorkout> {
    return this.call<ApiWorkout>('get', `/workouts/${id}`);
  }

  async findWorkout(name: string): Promise<ApiWorkout | undefined> {
    const match = (await this.listWorkouts()).find((w) => w.name === name);
    return match ? this.getWorkout(match.id) : undefined;
  }

  deleteWorkout(id: number): Promise<unknown> {
    return this.call('delete', `/workouts/${id}`);
  }

  listTemplates(): Promise<ApiTemplate[]> {
    return this.call<ApiTemplate[]>('get', '/templates');
  }

  deleteTemplate(id: number): Promise<unknown> {
    return this.call('delete', `/templates/${id}`);
  }

  listExercises(): Promise<ApiExercise[]> {
    return this.call<ApiExercise[]>('get', '/exercises');
  }

  /** Deletes only records created by this suite (name starts with the E2E prefix). */
  async cleanup(): Promise<{ workouts: number; templates: number }> {
    // Names dictated by voice start with "E2e".
    const isOurs = (name: string) => name.toUpperCase().startsWith(`${TEST_PREFIX} `);
    let workouts = 0;
    let templates = 0;
    for (const w of await this.listWorkouts()) {
      if (isOurs(w.name)) {
        await this.deleteWorkout(w.id).then(() => workouts++).catch(() => undefined);
      }
    }
    for (const t of await this.listTemplates()) {
      if (isOurs(t.name)) {
        await this.deleteTemplate(t.id).then(() => templates++).catch(() => undefined);
      }
    }
    for (const e of await this.listExercises()) {
      if (!e.is_global && isOurs(e.name)) await this.call('post', `/exercises/${e.id}/archive`).catch(() => undefined);
    }
    return { workouts, templates };
  }
}
