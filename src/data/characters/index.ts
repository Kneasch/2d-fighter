import type { CharacterData } from '../../sim/types';
import brawler from './brawler.json';
import striker from './striker.json';

/** To add a character: drop a JSON file next to this one and list it here. */
export const characters: Record<string, CharacterData> = { brawler, striker };
