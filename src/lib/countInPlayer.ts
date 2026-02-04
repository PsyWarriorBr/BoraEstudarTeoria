import { Audio } from 'expo-av';

let sound: Audio.Sound | null = null;
let currentPlayId = 0;

export const stopCountIn = async () => {
    currentPlayId++;
    if (sound) {
        try {
            await sound.stopAsync();
            await sound.unloadAsync();
        } catch (e) {
            // Ignore errors during stop/unload
        }
        sound = null;
    }
};

export const playCountIn = (): Promise<void> => {
    return new Promise(async (resolve) => {
        // Stop any previous sound
        await stopCountIn();
        
        currentPlayId++;
        const myId = currentPlayId;
        console.log(`CountIn: Starting Run ID ${myId}`);
        
        try {
            // Load the sample
            const { sound: newSound } = await Audio.Sound.createAsync(
                require('../../assets/samples/countin/1.wav'),
                { shouldPlay: true }
            );
            
            // If run ID changed while loading, abort
            if (myId !== currentPlayId) {
                console.log(`CountIn: Run ID mismatch after load (${myId} vs ${currentPlayId}), stopping`);
                await newSound.unloadAsync();
                return; // Do not resolve, let the new run handle it (or just resolve to clean up?)
                        // Actually, if we don't resolve, the awaiter might hang?
                        // But the awaiter checks runId too.
                        // Safe to just return.
            }

            sound = newSound;
            
            newSound.setOnPlaybackStatusUpdate(async (status) => {
                if (myId !== currentPlayId) return; 
                
                if (status.isLoaded && status.didJustFinish) {
                    console.log(`CountIn: Finished (Run ID ${myId})`);
                    await newSound.unloadAsync();
                    if (sound === newSound) sound = null;
                    resolve();
                }
            });
        } catch (error) {
            console.error('CountIn error:', error);
            resolve(); // Resolve to allow flow to continue (or fail gracefully)
        }
    });
};
