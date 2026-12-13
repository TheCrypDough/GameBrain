// The worklet never copies the microphone to its output. Send signed PCM
// in small batches, including the partial batch when Stop is pressed.
class VoiceInput extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.remaining = Math.floor(sampleRate * processorOptions.limit);
    this.batch = new Int16Array(2048);
    this.used = 0;
    this.port.onmessage = ({ data }) => {
      if (data === 'start') this.active = true;
      if (data === 'stop') this.flush(true);
    };
  }
  flush(done) {
    const block = this.batch.slice(0, this.used);
    this.port.postMessage({ block, done }, [block.buffer]);
    this.used = 0;
    this.done = done;
  }
  process(inputs) {
    if (this.done) return false;
    const input = inputs[0]?.[0];
    if (!this.active || !input) return true;
    for (const value of input) {
      this.batch[this.used++] = Math.round(Math.max(-1, Math.min(1, value)) * 32767);
      if (!--this.remaining) {
        this.flush(true);
        return false;
      }
      if (this.used === this.batch.length) this.flush(false);
    }
    return true;
  }
}
registerProcessor('voice-input', VoiceInput);
