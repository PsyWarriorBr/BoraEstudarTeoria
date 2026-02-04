// Map of Available Samples
// Using require for React Native/Expo asset bundling
export const RAW_SAMPLES: Record<string, any> = {
  "A2": require('../../../assets/samples/nylon/A2.wav'),
  "A3": require('../../../assets/samples/nylon/A3.wav'),
  "A4": require('../../../assets/samples/nylon/A4.wav'),
  "A#2": require('../../../assets/samples/nylon/AS2.wav'),
  "A#3": require('../../../assets/samples/nylon/AS3.wav'),
  "A#4": require('../../../assets/samples/nylon/AS4.wav'),
  "B2": require('../../../assets/samples/nylon/B2.wav'),
  "B3": require('../../../assets/samples/nylon/B3.wav'),
  "B4": require('../../../assets/samples/nylon/B4.wav'),
  "C3": require('../../../assets/samples/nylon/C3.wav'),
  "C4": require('../../../assets/samples/nylon/C4.wav'),
  "C5": require('../../../assets/samples/nylon/C5.wav'),
  "C#3": require('../../../assets/samples/nylon/CS3.wav'),
  "C#4": require('../../../assets/samples/nylon/CS4.wav'),
  "D2": require('../../../assets/samples/nylon/D2.wav'),
  "D3": require('../../../assets/samples/nylon/D3.wav'),
  "D4": require('../../../assets/samples/nylon/D4.wav'),
  "D#2": require('../../../assets/samples/nylon/DS2.wav'),
  "D#3": require('../../../assets/samples/nylon/DS3.wav'),
  "D#4": require('../../../assets/samples/nylon/DS4.wav'),
  "E2": require('../../../assets/samples/nylon/E2.wav'),
  "E3": require('../../../assets/samples/nylon/E3.wav'),
  "E4": require('../../../assets/samples/nylon/E4.wav'),
  "E5": require('../../../assets/samples/nylon/E5.wav'),
  "F2": require('../../../assets/samples/nylon/F2.wav'),
  "F3": require('../../../assets/samples/nylon/F3.wav'),
  "F4": require('../../../assets/samples/nylon/F4.wav'),
  "F#2": require('../../../assets/samples/nylon/FS2.wav'),
  "F#3": require('../../../assets/samples/nylon/FS3.wav'),
  "F#4": require('../../../assets/samples/nylon/FS4.wav'),
  "G2": require('../../../assets/samples/nylon/G2.wav'),
  "G3": require('../../../assets/samples/nylon/G3.wav'),
  "G4": require('../../../assets/samples/nylon/G4.wav'),
  "G#2": require('../../../assets/samples/nylon/GS2.wav'),
  "G#3": require('../../../assets/samples/nylon/GS3.wav'),
  "G#4": require('../../../assets/samples/nylon/GS4.wav'),
};

const TONE_NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

// Helper: MIDI to Note Name (e.g. 60 -> "C4")
export const getNoteName = (midi: number) => {
    const octave = Math.floor(midi / 12) - 1;
    const noteIndex = midi % 12;
    return `${TONE_NOTE_NAMES[noteIndex]}${octave}`;
};
