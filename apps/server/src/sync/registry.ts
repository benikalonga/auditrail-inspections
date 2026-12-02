import { inspectionCommands } from '../domain/inspections';
import type { CommandRegistry } from './engine';

export const registry: CommandRegistry = {
  ...inspectionCommands,
};
