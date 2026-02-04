import { getScaleNotes, MODES } from './music';
import { NOTES } from './constants';

// Helper to remove elements at specific indices
function removeIndices<T>(array: T[], indicesToRemove: number[]): T[] {
  return array.filter((_, index) => !indicesToRemove.includes(index));
}

export type PentatonicType = 'major' | 'minor';

/**
 * Derives the Pentatonic Scale notes based on the Parent Major Scale.
 * 
 * Rules:
 * - Major Penta: Remove 4th (index 3) and 7th (index 6) from Parent Major.
 * - Minor Penta: Same notes (Relative Minor), just different conceptual start.
 * 
 * Returns an array of 5 Note Indices (0-11).
 * Rotated to start near the requested Mode's root.
 */
export function getPentatonicScale(
    rootIndex: number, 
    _modeIndex: number, // Ignored
    type: PentatonicType
): number[] {
    const parentMajorNotes = getScaleNotes(rootIndex, 0);
    
    // Determine which indices to keep from the Parent Major or Aeolian
    // But it's easier to just construct from Intervals relative to Root
    // Major: 0, 2, 4, 7, 9
    // Minor: 0, 3, 5, 7, 10
    
    const intervals = type === 'major'
        ? [0, 2, 4, 7, 9]
        : [0, 3, 5, 7, 10];
        
    return intervals.map(interval => (rootIndex + interval) % 12);
}

/**
 * Returns the "Blue Note" index for the given pentatonic scale.
 * - Major Pentatonic: b3 (Interval 3)
 * - Minor Pentatonic: b5 (Interval 6)
 */
export function getPentatonicBlueNote(
    rootIndex: number,
    type: PentatonicType
): number {
    const interval = type === 'major' ? 3 : 6;
    return (rootIndex + interval) % 12;
}
