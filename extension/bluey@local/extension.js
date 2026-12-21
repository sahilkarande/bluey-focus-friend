import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {BlueyServer} from './server.js';

const PORT = 8765;
const decoder = new TextDecoder();

function readFile(path) {
    try {
        const [ok, bytes] = GLib.file_get_contents(path);
        return ok ? decoder.decode(bytes).trim() : null;
    } catch (e) {
        return null;
    }
}

export default class BlueyExtension extends Extension {
    enable() {
        this._lastKey = '';
        this._lastSend = 0;
        this._lastMove = 0;
        this._typing = false;
        this._server = new BlueyServer(this.dir.get_child('face'), PORT, () => this._onClient());
        try {
            this._server.start();
        } catch (e) {
            console.error(`Bluey: cannot listen on port ${PORT}: ${e.message}`);
        }
        this._idle = global.backend.get_core_idle_monitor();
        this._focusWin = null;
        this._titleId = 0;
        this._focusId = global.display.connect('notify::focus-window', () => this._onFocus());
        this._sessionId = Main.sessionMode.connect('updated', () => this._send(true));

        // Notifications: only the app name is passed on, never the content.
        this._sourceSignals = new Map();
        this._trayId = Main.messageTray.connect('source-added', (_t, source) => this._watchSource(source));
        Main.messageTray.getSources().forEach(s => this._watchSource(s));

        this._tick = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 16, () => {
            this._send(false);
            return GLib.SOURCE_CONTINUE;
        });
        this._infoTick = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 20, () => {
            this._sendInfo();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _onClient() {
        this._send(true);
        this._sendInfo();
        this._sendFocus(true);
    }

    _watchSource(source) {
        if (this._sourceSignals.has(source))
            return;
        try {
            const id = source.connect('notification-added', () => {
                if (this._server?.clients)
                    this._server.broadcast(JSON.stringify({t: 'n', app: source.title ?? ''}));
            });
            const destroyId = source.connect('destroy', () => this._sourceSignals?.delete(source));
            this._sourceSignals.set(source, [id, destroyId]);
        } catch (e) {
            console.warn(`Bluey: cannot watch notifications: ${e.message}`);
        }
    }

    _onFocus() {
        // also follow title changes, so switching browser tabs counts
        if (this._focusWin && this._titleId)
            this._focusWin.disconnect(this._titleId);
        this._focusWin = global.display.focus_window;
        this._titleId = this._focusWin?.connect('notify::title', () => this._sendFocus(false, false)) ?? 0;
        this._focusWin?.connectObject?.('unmanaged', () => {
            this._focusWin = null;
            this._titleId = 0;
        }, this);
        this._sendFocus(false, true);
    }

    _sendFocus(initial = false, switched = false) {
        if (!this._server?.clients)
            return;
        const w = global.display.focus_window;
        this._server.broadcast(JSON.stringify({
            t: 'f', initial, sw: switched,
            app: w?.get_wm_class() ?? '',
            title: w?.get_title() ?? '',
        }));
    }

    _sendInfo() {
        if (!this._server?.clients)
            return;
        let bat = null;
        for (const n of ['BAT0', 'BAT1', 'BAT2', 'BATT']) {
            const c = readFile(`/sys/class/power_supply/${n}/capacity`);
            if (c !== null) {
                bat = Number(c);
                break;
            }
        }
        const ac = readFile('/sys/class/power_supply/AC/online') ?? readFile('/sys/class/power_supply/ACAD/online');
        let temp = null;
        for (let i = 0; i < 32; i++) {
            const type = readFile(`/sys/class/thermal/thermal_zone${i}/type`);
            if (type === null)
                break;
            if (type === 'x86_pkg_temp' || type === 'TCPU' || type === 'k10temp') {
                temp = Number(readFile(`/sys/class/thermal/thermal_zone${i}/temp`)) / 1000;
                if (type === 'x86_pkg_temp')
                    break;
            }
        }
        this._server.broadcast(JSON.stringify({t: 'i', bat, ac: ac === '1', temp}));
    }

    _send(force) {
        if (!this._server?.clients)
            return;
        const [x, y] = global.get_pointer();
        const now = GLib.get_monotonic_time() / 1000;
        const key = `${x},${y}`;
        if (key !== this._lastKey)
            this._lastMove = now;
        const idle = this._idle.get_idletime();
        // Input is happening but the pointer is still: that's the keyboard.
        const typing = idle < 400 && now - this._lastMove > 600;
        const typingChanged = typing !== this._typing;
        this._typing = typing;
        if (!force && !typingChanged && key === this._lastKey && now - this._lastSend < 500)
            return;
        this._lastKey = key;
        this._lastSend = now;
        this._server.broadcast(JSON.stringify({
            t: 's', x, y,
            w: global.stage.width, h: global.stage.height,
            i: idle, k: typing,
            l: Main.sessionMode.isLocked,
        }));
    }

    disable() {
        for (const id of [this._tick, this._infoTick]) {
            if (id)
                GLib.source_remove(id);
        }
        this._tick = this._infoTick = 0;
        if (this._focusId)
            global.display.disconnect(this._focusId);
        if (this._sessionId)
            Main.sessionMode.disconnect(this._sessionId);
        if (this._trayId)
            Main.messageTray.disconnect(this._trayId);
        this._focusId = this._sessionId = this._trayId = 0;
        if (this._focusWin && this._titleId)
            this._focusWin.disconnect(this._titleId);
        this._focusWin?.disconnectObject?.(this);
        this._focusWin = null;
        this._titleId = 0;
        for (const [source, ids] of this._sourceSignals ?? [])
            ids.forEach(id => source.disconnect(id));
        this._sourceSignals = null;
        this._server?.stop();
        this._server = null;
        this._idle = null;
    }
}
