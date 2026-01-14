/**
 * MIDI Viewer Application
 * Tone.Part 기반 스케줄링 + 드럼 지원
 */

// GM (General MIDI) 악기 매핑 -> Synth 타입
const GM_SYNTH_CONFIG = {
    piano: { oscillator: { type: 'triangle' }, envelope: { attack: 0.005, decay: 0.3, sustain: 0.4, release: 1.2 } },
    organ: { oscillator: { type: 'sine' }, envelope: { attack: 0.05, decay: 0.1, sustain: 0.8, release: 0.3 } },
    guitar: { oscillator: { type: 'sawtooth' }, envelope: { attack: 0.01, decay: 0.5, sustain: 0.2, release: 0.5 } },
    bass: { oscillator: { type: 'square' }, envelope: { attack: 0.01, decay: 0.2, sustain: 0.6, release: 0.4 } },
    strings: { oscillator: { type: 'sawtooth' }, envelope: { attack: 0.15, decay: 0.3, sustain: 0.7, release: 0.8 } },
    brass: { oscillator: { type: 'square' }, envelope: { attack: 0.08, decay: 0.2, sustain: 0.6, release: 0.3 } },
    flute: { oscillator: { type: 'sine' }, envelope: { attack: 0.08, decay: 0.15, sustain: 0.7, release: 0.5 } },
    synth: { oscillator: { type: 'sawtooth' }, envelope: { attack: 0.01, decay: 0.2, sustain: 0.5, release: 0.3 } },
    pad: { oscillator: { type: 'sine' }, envelope: { attack: 0.5, decay: 0.5, sustain: 0.8, release: 1.5 } },
    bell: { oscillator: { type: 'sine' }, envelope: { attack: 0.001, decay: 0.8, sustain: 0.1, release: 0.5 } },
    default: { oscillator: { type: 'triangle' }, envelope: { attack: 0.02, decay: 0.1, sustain: 0.3, release: 0.8 } }
};

function getSynthConfigForProgram(programNumber) {
    if (programNumber >= 0 && programNumber <= 7) return GM_SYNTH_CONFIG.piano;
    if (programNumber >= 16 && programNumber <= 23) return GM_SYNTH_CONFIG.organ;
    if (programNumber >= 24 && programNumber <= 31) return GM_SYNTH_CONFIG.guitar;
    if (programNumber >= 32 && programNumber <= 39) return GM_SYNTH_CONFIG.bass;
    if (programNumber >= 40 && programNumber <= 55) return GM_SYNTH_CONFIG.strings;
    if (programNumber >= 56 && programNumber <= 63) return GM_SYNTH_CONFIG.brass;
    if (programNumber >= 64 && programNumber <= 79) return GM_SYNTH_CONFIG.flute;
    if (programNumber >= 80 && programNumber <= 87) return GM_SYNTH_CONFIG.synth;
    if (programNumber >= 88 && programNumber <= 95) return GM_SYNTH_CONFIG.pad;
    if (programNumber >= 8 && programNumber <= 15) return GM_SYNTH_CONFIG.bell;
    return GM_SYNTH_CONFIG.default;
}

/**
 * 드럼 신디사이저 생성 (NoiseSynth + MembraneSynth 조합)
 */
function createDrumSynth() {
    // 드럼용 멀티 신디사이저
    return {
        kick: new Tone.MembraneSynth({
            pitchDecay: 0.05,
            octaves: 6,
            oscillator: { type: 'sine' },
            envelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.4 }
        }),
        snare: new Tone.NoiseSynth({
            noise: { type: 'white' },
            envelope: { attack: 0.001, decay: 0.2, sustain: 0, release: 0.1 }
        }),
        hihat: new Tone.NoiseSynth({
            noise: { type: 'white' },
            envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 }
        }),
        tom: new Tone.MembraneSynth({
            pitchDecay: 0.08,
            octaves: 4,
            oscillator: { type: 'sine' },
            envelope: { attack: 0.001, decay: 0.3, sustain: 0, release: 0.3 }
        })
    };
}

/**
 * MIDI 노트 번호에 따른 드럼 종류 반환
 */
function getDrumType(midiNote) {
    // GM 드럼 매핑 (간소화)
    if (midiNote === 35 || midiNote === 36) return 'kick';      // Kick
    if (midiNote === 38 || midiNote === 40) return 'snare';     // Snare
    if (midiNote >= 42 && midiNote <= 46) return 'hihat';       // Hi-hat
    if (midiNote >= 41 && midiNote <= 48 && midiNote !== 42 && midiNote !== 44 && midiNote !== 46) return 'tom';
    if (midiNote >= 49 && midiNote <= 52) return 'hihat';       // Cymbals -> hihat로 대체
    if (midiNote >= 53 && midiNote <= 59) return 'tom';         // Various toms
    return 'hihat';  // 기타 -> hihat로 대체
}

class MidiViewerApp {
    constructor() {
        // DOM Elements
        this.dropZone = document.getElementById('drop-zone');
        this.mainContent = document.getElementById('main-content');
        this.fileInput = document.getElementById('file-input');
        this.loadingOverlay = document.getElementById('loading-overlay');
        this.playBtn = document.getElementById('play-btn');
        this.stopBtn = document.getElementById('stop-btn');
        this.playhead = document.getElementById('playhead');
        this.currentTimeEl = document.getElementById('current-time');
        this.totalTimeEl = document.getElementById('total-time');
        this.trackInfoEl = document.getElementById('track-info');
        this.zoomInBtn = document.getElementById('zoom-in-btn');
        this.zoomOutBtn = document.getElementById('zoom-out-btn');
        this.zoomLevelEl = document.getElementById('zoom-level');
        this.newFileBtn = document.getElementById('new-file-btn');
        this.volumeSlider = document.getElementById('volume-slider');
        this.pianoRollWrapper = document.querySelector('.piano-roll-wrapper');

        // State
        this.midi = null;
        this.isPlaying = false;
        this.currentTime = 0;
        this.synths = [];
        this.drumSynths = [];  // 드럼 전용
        this.parts = [];
        this.trackMuted = [];
        this.trackBadges = [];
        this.trackLastActive = [];
        this.animationId = null;
        this.masterVolume = new Tone.Volume(-6).toDestination();

        // Piano Roll
        this.pianoRoll = new PianoRoll('piano-roll-canvas', 'piano-keys');

        // Initialize
        this.bindEvents();
    }

    bindEvents() {
        this.fileInput.addEventListener('change', (e) => this.handleFileSelect(e));

        // Drop Zone 이벤트
        this.dropZone.addEventListener('dragover', (e) => this.handleDragOver(e));
        this.dropZone.addEventListener('dragleave', (e) => this.handleDragLeave(e));
        this.dropZone.addEventListener('drop', (e) => this.handleDrop(e));
        this.dropZone.addEventListener('click', () => this.fileInput.click());

        // Main Content에도 드래그 드롭 (재생 중 새 파일 드래그용)
        this.mainContent.addEventListener('dragover', (e) => this.handleDragOver(e));
        this.mainContent.addEventListener('dragleave', (e) => this.handleDragLeave(e));
        this.mainContent.addEventListener('drop', (e) => this.handleDrop(e));

        this.playBtn.addEventListener('click', () => this.togglePlay());
        this.stopBtn.addEventListener('click', () => this.stop());

        if (this.volumeSlider) {
            this.volumeSlider.addEventListener('input', (e) => this.setVolume(e.target.value));
        }

        this.zoomInBtn.addEventListener('click', () => this.zoomIn());
        this.zoomOutBtn.addEventListener('click', () => this.zoomOut());
        this.newFileBtn.addEventListener('click', () => this.reset());
        document.getElementById('piano-roll-canvas').addEventListener('click', (e) => this.handleCanvasClick(e));

        window.addEventListener('resize', () => {
            if (this.midi) {
                this.pianoRoll.resize();
                this.pianoRoll.render();
            }
        });

        document.addEventListener('keydown', (e) => {
            if (e.code === 'Space' && this.midi) {
                e.preventDefault();
                this.togglePlay();
            }
        });
    }

    setVolume(value) {
        const volume = (value / 100) * 40 - 30;
        this.masterVolume.volume.value = volume;
    }

    handleFileSelect(e) {
        const file = e.target.files[0];
        if (file) {
            this.loadMidiFile(file);
        }
        // 같은 파일을 다시 선택할 수 있도록 값 리셋
        e.target.value = '';
    }

    handleDragOver(e) {
        e.preventDefault();
        e.stopPropagation();
        this.dropZone.classList.add('dragover');
    }

    handleDragLeave(e) {
        e.preventDefault();
        e.stopPropagation();
        this.dropZone.classList.remove('dragover');
    }

    handleDrop(e) {
        e.preventDefault();
        e.stopPropagation();
        this.dropZone.classList.remove('dragover');
        const file = e.dataTransfer.files[0];
        if (file && (file.name.endsWith('.mid') || file.name.endsWith('.midi'))) {
            this.loadMidiFile(file);
        } else {
            alert('MIDI 파일(.mid, .midi)만 지원됩니다.');
        }
    }

    async loadMidiFile(file) {
        // 기존 재생 중지 및 리소스 정리
        this.stop();
        this.disposeAll();

        this.showLoading(true);

        try {
            const arrayBuffer = await file.arrayBuffer();
            this.midi = new Midi(arrayBuffer);

            console.log('MIDI Loaded:', this.midi);
            console.log('Tracks:', this.midi.tracks.length);

            const notes = this.extractNotes();
            this.pianoRoll.setNotes(notes, this.midi.duration);
            this.updateTrackInfo();
            this.totalTimeEl.textContent = this.formatTime(this.midi.duration);
            this.currentTimeEl.textContent = '0:00';

            this.initSynthsAndParts();

            this.dropZone.style.display = 'none';
            this.mainContent.style.display = 'flex';
            this.updatePlayhead(0);

        } catch (error) {
            console.error('MIDI 로드 실패:', error);
            alert('MIDI 파일을 로드하는 데 실패했습니다.\n' + error.message);
        } finally {
            this.showLoading(false);
        }
    }

    extractNotes() {
        const notes = [];
        this.midi.tracks.forEach((track, trackIndex) => {
            track.notes.forEach(note => {
                notes.push({
                    note: note.midi,
                    time: note.time,
                    duration: note.duration,
                    velocity: note.velocity * 127,
                    track: trackIndex,
                    name: note.name
                });
            });
        });
        notes.sort((a, b) => a.time - b.time);
        return notes;
    }

    updateTrackInfo() {
        this.trackInfoEl.innerHTML = '';
        this.trackMuted = [];
        this.trackBadges = [];
        this.trackLastActive = [];

        const trackColors = [
            '#ef4444', '#f97316', '#eab308', '#22c55e',
            '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'
        ];

        this.midi.tracks.forEach((track, index) => {
            this.trackLastActive.push(0);

            if (track.notes.length === 0) {
                this.trackMuted.push(false);
                this.trackBadges.push(null);
                return;
            }

            this.trackMuted.push(false);

            const badge = document.createElement('div');
            badge.className = 'track-badge';
            badge.dataset.trackIndex = index;
            badge.style.cursor = 'pointer';
            badge.title = '클릭하여 음소거 토글';

            const color = trackColors[index % trackColors.length];
            const isDrum = track.channel === 9 || (track.instrument && track.instrument.percussion);
            const instrumentName = isDrum ? 'Drums' : this.getInstrumentName(track.instrument?.number || 0);

            badge.innerHTML = `
                <span class="track-color" style="background: ${color}"></span>
                <span class="track-name">${track.name || instrumentName || `Track ${index + 1}`}</span>
            `;

            badge.addEventListener('click', () => this.toggleTrackMute(index, badge));
            this.trackInfoEl.appendChild(badge);
            this.trackBadges.push(badge);
        });
    }

    getInstrumentName(programNumber) {
        const names = {
            0: 'Piano', 8: 'Celesta', 16: 'Organ', 24: 'Guitar', 32: 'Bass',
            40: 'Violin', 48: 'Strings', 56: 'Trumpet', 64: 'Saxophone',
            72: 'Flute', 80: 'Synth Lead', 88: 'Pad'
        };
        const baseProgram = Math.floor(programNumber / 8) * 8;
        return names[baseProgram] || 'Instrument';
    }

    toggleTrackMute(trackIndex, badgeElement) {
        this.trackMuted[trackIndex] = !this.trackMuted[trackIndex];
        const isMuted = this.trackMuted[trackIndex];

        badgeElement.classList.toggle('muted', isMuted);
        badgeElement.style.opacity = isMuted ? '0.5' : '1';

        const synth = this.synths[trackIndex];
        if (synth) {
            if (synth.kick) {
                // 드럼 synth
                synth.kick.volume.value = isMuted ? -Infinity : -6;
                synth.snare.volume.value = isMuted ? -Infinity : -6;
                synth.hihat.volume.value = isMuted ? -Infinity : -10;
                synth.tom.volume.value = isMuted ? -Infinity : -6;
            } else {
                synth.volume.value = isMuted ? -Infinity : -6;
            }
        }

        this.pianoRoll.setTrackMuted(trackIndex, isMuted);
    }

    updateTrackActiveState(currentTime) {
        if (!this.midi) return;

        this.midi.tracks.forEach((track, index) => {
            const badge = this.trackBadges[index];
            if (!badge || this.trackMuted[index]) return;

            let isActive = false;
            for (const note of track.notes) {
                const noteEnd = note.time + note.duration;
                if ((currentTime >= note.time && currentTime <= noteEnd) ||
                    (noteEnd >= currentTime - 1 && noteEnd <= currentTime)) {
                    isActive = true;
                    break;
                }
            }

            if (isActive) {
                badge.classList.add('active');
                this.trackLastActive[index] = currentTime;
            } else {
                badge.classList.remove('active');
            }
        });
    }

    initSynthsAndParts() {
        this.disposeAll();

        this.midi.tracks.forEach((track, index) => {
            if (track.notes.length === 0) {
                this.synths.push(null);
                this.parts.push(null);
                return;
            }

            // 드럼 트랙 감지 (채널 10 = 인덱스 9, 또는 percussion 플래그)
            const isDrum = track.channel === 9 || (track.instrument && track.instrument.percussion);

            if (isDrum) {
                // 드럼 신디사이저
                const drumSynth = createDrumSynth();
                drumSynth.kick.connect(this.masterVolume);
                drumSynth.snare.connect(this.masterVolume);
                drumSynth.hihat.connect(this.masterVolume);
                drumSynth.tom.connect(this.masterVolume);

                drumSynth.kick.volume.value = -6;
                drumSynth.snare.volume.value = -6;
                drumSynth.hihat.volume.value = -10;
                drumSynth.tom.volume.value = -6;

                this.synths.push(drumSynth);

                const partNotes = track.notes.map(note => ({
                    time: note.time,
                    note: note.midi,
                    duration: note.duration,
                    velocity: note.velocity
                }));

                const part = new Tone.Part((time, value) => {
                    if (!this.trackMuted[index]) {
                        const drumType = getDrumType(value.note);
                        if (drumType === 'kick') {
                            drumSynth.kick.triggerAttackRelease('C1', '8n', time, value.velocity);
                        } else if (drumType === 'snare') {
                            drumSynth.snare.triggerAttackRelease('8n', time, value.velocity);
                        } else if (drumType === 'hihat') {
                            drumSynth.hihat.triggerAttackRelease('32n', time, value.velocity * 0.5);
                        } else if (drumType === 'tom') {
                            drumSynth.tom.triggerAttackRelease('C2', '8n', time, value.velocity);
                        }
                    }
                }, partNotes);

                part.start(0);
                this.parts.push(part);
            } else {
                // 일반 악기
                const programNumber = track.instrument?.number || 0;
                const config = getSynthConfigForProgram(programNumber);

                const synth = new Tone.PolySynth(Tone.Synth, config);
                synth.connect(this.masterVolume);
                synth.volume.value = -6;
                this.synths.push(synth);

                const partNotes = track.notes.map(note => ({
                    time: note.time,
                    note: note.name,
                    duration: note.duration,
                    velocity: note.velocity
                }));

                const part = new Tone.Part((time, value) => {
                    if (!this.trackMuted[index]) {
                        synth.triggerAttackRelease(value.note, value.duration, time, value.velocity);
                    }
                }, partNotes);

                part.start(0);
                this.parts.push(part);
            }
        });
    }

    disposeAll() {
        this.parts.forEach(part => {
            if (part) {
                part.stop();
                part.dispose();
            }
        });
        this.parts = [];

        this.synths.forEach(synth => {
            if (synth) {
                if (synth.kick) {
                    // 드럼 synth
                    synth.kick.dispose();
                    synth.snare.dispose();
                    synth.hihat.dispose();
                    synth.tom.dispose();
                } else {
                    synth.releaseAll();
                    synth.dispose();
                }
            }
        });
        this.synths = [];

        Tone.Transport.stop();
        Tone.Transport.cancel(0);
        Tone.Transport.seconds = 0;
    }

    async togglePlay() {
        if (!this.midi) return;

        if (Tone.context.state !== 'running') {
            await Tone.start();
        }

        if (this.isPlaying) {
            this.pause();
        } else {
            this.play();
        }
    }

    play() {
        this.isPlaying = true;
        this.playBtn.classList.add('playing');

        Tone.Transport.seconds = this.currentTime;
        Tone.Transport.start();

        this.animate();
    }

    pause() {
        this.isPlaying = false;
        this.playBtn.classList.remove('playing');

        Tone.Transport.pause();
        this.currentTime = Tone.Transport.seconds;

        this.synths.forEach(synth => {
            if (synth) {
                if (synth.kick) {
                    // 드럼은 별도 처리 불필요 (짧은 소리)
                } else {
                    synth.releaseAll();
                }
            }
        });

        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
    }

    stop() {
        this.isPlaying = false;
        this.playBtn.classList.remove('playing');

        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }

        Tone.Transport.stop();
        Tone.Transport.seconds = 0;

        this.synths.forEach(synth => {
            if (synth && !synth.kick) {
                synth.releaseAll();
            }
        });

        this.currentTime = 0;
        this.updatePlayhead(0);
        this.currentTimeEl.textContent = '0:00';
        this.pianoRoll.updateActiveNotes(0);
        this.pianoRollWrapper.scrollLeft = 0;

        this.trackBadges.forEach(badge => {
            if (badge) badge.classList.remove('active');
        });
    }

    animate() {
        if (!this.isPlaying) return;

        this.currentTime = Tone.Transport.seconds;

        if (this.currentTime >= this.midi.duration) {
            this.stop();
            return;
        }

        this.updatePlayhead(this.currentTime);
        this.currentTimeEl.textContent = this.formatTime(this.currentTime);
        this.pianoRoll.updateActiveNotes(this.currentTime);
        this.pianoRoll.updateScroll(this.currentTime, this.pianoRollWrapper);
        this.updateTrackActiveState(this.currentTime);

        this.animationId = requestAnimationFrame(() => this.animate());
    }

    updatePlayhead(time) {
        const x = this.pianoRoll.getPlayheadPosition(time);
        this.playhead.style.left = `${x}px`;
    }

    handleCanvasClick(e) {
        if (!this.midi) return;

        const wasPlaying = this.isPlaying;

        if (wasPlaying) {
            this.pause();
        }

        const wrapperRect = this.pianoRollWrapper.getBoundingClientRect();
        const scrollLeft = this.pianoRollWrapper.scrollLeft;
        const clickX = e.clientX - wrapperRect.left + scrollLeft;

        const pps = this.pianoRoll.pixelsPerSecond * this.pianoRoll.zoom;
        const time = clickX / pps;

        this.currentTime = Math.max(0, Math.min(time, this.midi.duration));
        Tone.Transport.seconds = this.currentTime;

        this.currentTimeEl.textContent = this.formatTime(this.currentTime);
        this.updatePlayhead(this.currentTime);
        this.pianoRoll.updateActiveNotes(this.currentTime);

        if (wasPlaying) {
            this.play();
        }
    }

    zoomIn() {
        const newZoom = this.pianoRoll.setZoom(this.pianoRoll.zoom + 0.25);
        this.zoomLevelEl.textContent = `${Math.round(newZoom * 100)}%`;
        this.updatePlayhead(this.currentTime);
    }

    zoomOut() {
        const newZoom = this.pianoRoll.setZoom(this.pianoRoll.zoom - 0.25);
        this.zoomLevelEl.textContent = `${Math.round(newZoom * 100)}%`;
        this.updatePlayhead(this.currentTime);
    }

    reset() {
        this.stop();
        this.disposeAll();
        this.midi = null;
        this.trackMuted = [];
        this.trackBadges = [];
        this.trackLastActive = [];

        this.mainContent.style.display = 'none';
        this.dropZone.style.display = 'flex';
        this.fileInput.value = '';
    }

    showLoading(show) {
        this.loadingOverlay.style.display = show ? 'flex' : 'none';
    }

    formatTime(seconds) {
        const mins = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.app = new MidiViewerApp();
});
