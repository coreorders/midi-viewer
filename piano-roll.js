/**
 * Piano Roll Renderer
 * Canvas 기반 피아노 롤 시각화
 */

class PianoRoll {
    constructor(canvasId, pianoKeysId) {
        this.canvas = document.getElementById(canvasId);
        this.ctx = this.canvas.getContext('2d');
        this.pianoKeysContainer = document.getElementById(pianoKeysId);

        // Configuration
        this.noteHeight = 12;  // 각 노트의 높이 (픽셀)
        this.pixelsPerSecond = 100;  // 초당 픽셀 수
        this.minNote = 21;  // A0 (피아노 최저음)
        this.maxNote = 108; // C8 (피아노 최고음)
        this.totalNotes = this.maxNote - this.minNote + 1;

        // Track colors
        this.trackColors = [
            '#ef4444', '#f97316', '#eab308', '#22c55e',
            '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899',
            '#14b8a6', '#a855f7', '#f43f5e', '#84cc16'
        ];

        // State
        this.notes = [];
        this.duration = 0;
        this.zoom = 1;
        this.scrollX = 0;
        this.activeNotes = new Set();
        this.mutedTracks = new Set();  // 음소거된 트랙

        // Initialize piano keys
        this.renderPianoKeys();
    }

    /**
     * 피아노 건반 렌더링 (왼쪽 사이드바)
     */
    renderPianoKeys() {
        this.pianoKeysContainer.innerHTML = '';
        const containerHeight = this.totalNotes * this.noteHeight;
        this.pianoKeysContainer.style.height = `${containerHeight}px`;

        const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
        const blackNotes = [1, 3, 6, 8, 10]; // C#, D#, F#, G#, A#

        for (let note = this.maxNote; note >= this.minNote; note--) {
            const noteIndex = note % 12;
            const octave = Math.floor(note / 12) - 1;
            const isBlack = blackNotes.includes(noteIndex);
            const noteName = noteNames[noteIndex];

            const keyDiv = document.createElement('div');
            keyDiv.className = `piano-key ${isBlack ? 'black' : 'white'}`;
            keyDiv.dataset.note = note;
            keyDiv.style.height = `${this.noteHeight}px`;
            keyDiv.style.top = `${(this.maxNote - note) * this.noteHeight}px`;

            // C 노트에만 옥타브 표시
            if (noteIndex === 0) {
                keyDiv.textContent = `C${octave}`;
            }

            this.pianoKeysContainer.appendChild(keyDiv);
        }
    }

    /**
     * MIDI 노트 데이터 설정
     * @param {Array} notes - 노트 배열 [{note, time, duration, velocity, track}, ...]
     * @param {number} duration - 전체 재생 시간 (초)
     */
    setNotes(notes, duration) {
        this.notes = notes;
        this.duration = duration;
        this.mutedTracks.clear();
        this.resize();
        this.render();
    }

    /**
     * 트랙 음소거 설정
     * @param {number} trackIndex - 트랙 인덱스
     * @param {boolean} muted - 음소거 여부
     */
    setTrackMuted(trackIndex, muted) {
        if (muted) {
            this.mutedTracks.add(trackIndex);
        } else {
            this.mutedTracks.delete(trackIndex);
        }
        this.render();
    }

    /**
     * 캔버스 크기 조정
     */
    resize() {
        const container = this.canvas.parentElement;
        const width = Math.max(
            container.clientWidth,
            this.duration * this.pixelsPerSecond * this.zoom + 100
        );
        const height = this.totalNotes * this.noteHeight;

        this.canvas.width = width;
        this.canvas.height = height;
        this.canvas.style.width = `${width}px`;
        this.canvas.style.height = `${height}px`;

        // 피아노 건반 컨테이너 높이도 맞춤
        this.pianoKeysContainer.style.height = `${height}px`;
    }

    /**
     * 줌 레벨 설정
     * @param {number} zoom - 줌 배율 (0.5 ~ 3)
     */
    setZoom(zoom) {
        this.zoom = Math.max(0.5, Math.min(3, zoom));
        this.resize();
        this.render();
        return this.zoom;
    }

    /**
     * 피아노 롤 렌더링
     */
    render() {
        const ctx = this.ctx;
        const width = this.canvas.width;
        const height = this.canvas.height;

        // 배경 클리어
        ctx.fillStyle = '#0a0a0f';
        ctx.fillRect(0, 0, width, height);

        // 그리드 라인 그리기
        this.drawGrid();

        // 노트 그리기
        this.drawNotes();
    }

    /**
     * 그리드 라인 렌더링
     */
    drawGrid() {
        const ctx = this.ctx;
        const width = this.canvas.width;

        const blackNotes = [1, 3, 6, 8, 10];

        // 가로 라인 (각 노트)
        for (let note = this.minNote; note <= this.maxNote; note++) {
            const y = (this.maxNote - note) * this.noteHeight;
            const noteIndex = note % 12;
            const isBlack = blackNotes.includes(noteIndex);

            // 검은 건반 행은 약간 어둡게
            if (isBlack) {
                ctx.fillStyle = 'rgba(30, 41, 59, 0.3)';
                ctx.fillRect(0, y, width, this.noteHeight);
            }

            // C 노트는 강조
            if (noteIndex === 0) {
                ctx.strokeStyle = 'rgba(100, 116, 139, 0.5)';
            } else {
                ctx.strokeStyle = 'rgba(42, 42, 58, 0.8)';
            }

            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
        }

        // 세로 라인 (시간)
        const secondsInterval = this.zoom >= 1 ? 1 : 2;
        const pps = this.pixelsPerSecond * this.zoom;

        for (let t = 0; t <= this.duration; t += secondsInterval) {
            const x = t * pps;

            // 매 4초마다 강조
            if (t % 4 === 0) {
                ctx.strokeStyle = 'rgba(100, 116, 139, 0.4)';
            } else {
                ctx.strokeStyle = 'rgba(42, 42, 58, 0.6)';
            }

            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, this.canvas.height);
            ctx.stroke();
        }
    }

    /**
     * 노트 바 렌더링
     */
    drawNotes() {
        const ctx = this.ctx;
        const pps = this.pixelsPerSecond * this.zoom;

        for (const note of this.notes) {
            const x = note.time * pps;
            const y = (this.maxNote - note.note) * this.noteHeight;
            const width = Math.max(note.duration * pps, 3);  // 최소 3픽셀
            const height = this.noteHeight - 1;

            // 트랙 색상
            const color = this.trackColors[note.track % this.trackColors.length];

            // 음소거된 트랙은 어둡게 표시
            const isMuted = this.mutedTracks.has(note.track);

            // 활성 노트는 더 밝게
            const isActive = this.activeNotes.has(note) && !isMuted;

            // 노트 바 그리기
            ctx.fillStyle = isActive ? this.lightenColor(color, 30) : color;

            // 음소거된 트랙은 매우 투명하게
            if (isMuted) {
                ctx.globalAlpha = 0.15;
            } else {
                ctx.globalAlpha = 0.4 + (note.velocity / 127) * 0.6;  // velocity에 따른 투명도
            }

            // 둥근 모서리
            this.roundRect(ctx, x, y, width, height, 2);
            ctx.fill();

            // 활성 노트 테두리
            if (isActive) {
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 2;
                this.roundRect(ctx, x, y, width, height, 2);
                ctx.stroke();
            }

            ctx.globalAlpha = 1;
        }
    }

    /**
     * 둥근 모서리 사각형
     */
    roundRect(ctx, x, y, width, height, radius) {
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + width - radius, y);
        ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
        ctx.lineTo(x + width, y + height - radius);
        ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
        ctx.lineTo(x + radius, y + height);
        ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
    }

    /**
     * 색상 밝게 만들기
     */
    lightenColor(color, percent) {
        const num = parseInt(color.replace('#', ''), 16);
        const amt = Math.round(2.55 * percent);
        const R = (num >> 16) + amt;
        const G = (num >> 8 & 0x00FF) + amt;
        const B = (num & 0x0000FF) + amt;
        return '#' + (
            0x1000000 +
            (R < 255 ? R < 1 ? 0 : R : 255) * 0x10000 +
            (G < 255 ? G < 1 ? 0 : G : 255) * 0x100 +
            (B < 255 ? B < 1 ? 0 : B : 255)
        ).toString(16).slice(1);
    }

    /**
     * 현재 재생 시간에 따라 활성 노트 업데이트
     * @param {number} currentTime - 현재 재생 시간 (초)
     */
    updateActiveNotes(currentTime) {
        const previousActive = new Set(this.activeNotes);
        this.activeNotes.clear();

        const activeNoteNumbers = new Set();

        for (const note of this.notes) {
            // 음소거된 트랙은 제외
            if (this.mutedTracks.has(note.track)) continue;

            if (currentTime >= note.time && currentTime < note.time + note.duration) {
                this.activeNotes.add(note);
                activeNoteNumbers.add(note.note);
            }
        }

        // 피아노 건반 하이라이트 업데이트
        this.updatePianoKeyHighlights(activeNoteNumbers);

        // 변경이 있으면 다시 렌더링
        if (!this.setsEqual(previousActive, this.activeNotes)) {
            this.render();
        }
    }

    /**
     * 피아노 건반 하이라이트 업데이트
     */
    updatePianoKeyHighlights(activeNotes) {
        const keys = this.pianoKeysContainer.querySelectorAll('.piano-key');
        keys.forEach(key => {
            const note = parseInt(key.dataset.note);
            key.classList.toggle('active', activeNotes.has(note));
        });
    }

    /**
     * Set 비교
     */
    setsEqual(a, b) {
        if (a.size !== b.size) return false;
        for (const item of a) {
            if (!b.has(item)) return false;
        }
        return true;
    }

    /**
     * 플레이헤드 위치 계산 (픽셀)
     * @param {number} currentTime - 현재 재생 시간 (초)
     * @returns {number} - X 좌표 (픽셀)
     */
    getPlayheadPosition(currentTime) {
        return currentTime * this.pixelsPerSecond * this.zoom;
    }

    /**
     * 스크롤 위치 업데이트 (플레이헤드 따라가기)
     * @param {number} currentTime - 현재 재생 시간
     * @param {HTMLElement} wrapper - 스크롤 컨테이너
     */
    updateScroll(currentTime, wrapper) {
        const playheadX = this.getPlayheadPosition(currentTime);
        const viewportWidth = wrapper.clientWidth;
        const scrollLeft = wrapper.scrollLeft;

        // 플레이헤드가 화면 오른쪽 70% 지점을 넘어가면 스크롤
        const threshold = viewportWidth * 0.7;
        if (playheadX - scrollLeft > threshold) {
            wrapper.scrollLeft = playheadX - viewportWidth * 0.3;
        }
    }
}

// Export for use in app.js
window.PianoRoll = PianoRoll;
