export const SYNTH_HTML = `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>body { background: transparent; }</style>
</head>
<body>
<script>
  let audioCtx;
  let isPlaying = false;
  let currentTimer = null;
  let currentSequence = [];
  let currentIndex = 0;
  let currentMode = 'up'; // 'up', 'down', 'pingpong'
  let currentBpm = 40;
  let intervalMs = 1500;
  let direction = 1; // 1 for up, -1 for down (used in pingpong)

  function initAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  }

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function playTone(midi) {
    initAudio();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    
    osc.type = 'sawtooth'; // Synth-like sound
    osc.frequency.value = midiToFreq(midi);
    
    // Envelope
    gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.5);
    
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    
    osc.start();
    osc.stop(audioCtx.currentTime + 0.5);
  }

  function tick() {
    if (!isPlaying) return;
    
    // Safety check
    if (currentIndex < 0 || currentIndex >= currentSequence.length) {
         if (currentMode === 'down') currentIndex = currentSequence.length - 1;
         else currentIndex = 0;
    }

    const note = currentSequence[currentIndex];
    playTone(note);
    
    // Send status back to RN
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'TICK', index: currentIndex }));

    // Calculate next index
    if (currentMode === 'up') {
        currentIndex++;
        if (currentIndex >= currentSequence.length) currentIndex = 0;
    } else if (currentMode === 'down') {
        currentIndex--;
        if (currentIndex < 0) currentIndex = currentSequence.length - 1;
    } else if (currentMode === 'pingpong') {
        let nextIndex = currentIndex + direction;
        
        if (nextIndex >= currentSequence.length) {
            // Hit top, bounce back
            if (currentSequence.length > 1) {
                nextIndex = currentSequence.length - 2;
                direction = -1;
            } else {
                nextIndex = 0;
            }
        } else if (nextIndex < 0) {
            // Hit bottom, bounce up
            if (currentSequence.length > 1) {
                nextIndex = 1;
                direction = 1;
            } else {
                nextIndex = 0;
            }
        }
        currentIndex = nextIndex;
    }
  }

  // Message handler
  document.addEventListener('message', handleMessage);
  window.addEventListener('message', handleMessage);

  function handleMessage(event) {
    try {
        const data = JSON.parse(event.data);
        
        if (data.command === 'PLAY') {
        // ... (legacy support if needed, or remove)
        // For now, we keep it but prioritizing PLAY_TONE is key
        stop(); // Reset
        currentSequence = data.sequence; // Array of MIDI numbers
        currentBpm = data.bpm;
        currentMode = data.mode; // 'up', 'down', 'pingpong'
        intervalMs = 60000 / currentBpm;
        
        // Log for debugging
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'LOG', message: 'PLAY received', data: { len: currentSequence.length, bpm: currentBpm } }));
        
        // Set initial index
        if (currentMode === 'down') {
                currentIndex = currentSequence.length - 1;
            } else {
                currentIndex = 0;
                direction = 1;
            }
            
            isPlaying = true;
            initAudio();
            tick(); // Play first note immediately
            currentTimer = setInterval(tick, intervalMs);
            
    } else if (data.command === 'PLAY_TONE') {
        // Direct note control
        initAudio();
        playTone(data.note);
    } else if (data.command === 'STOP') {
            stop();
        }
    } catch (e) {
        // ignore
    }
  }

  function stop() {
    isPlaying = false;
    if (currentTimer) {
        clearInterval(currentTimer);
        currentTimer = null;
    }
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'STOPPED' }));
  }

</script>
</body>
</html>
`;