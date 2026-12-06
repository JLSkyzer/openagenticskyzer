// The microphone's AudioWorklet (src/audio/mic-recorder.ts): it hands every block of samples (Float32) to the page, nothing
// else. A file of the app because the page's policy refuses a worklet made from a blob: URL (measured, Electron 44).
class MicTap extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel && channel.length) this.port.postMessage(channel.slice(0));
    return true;
  }
}
registerProcessor('mic-tap', MicTap);
