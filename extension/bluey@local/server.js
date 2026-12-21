// Tiny local web + websocket server. No GNOME Shell imports, so it can be tested with plain gjs.
import Gio from 'gi://Gio';
import Soup from 'gi://Soup?version=3.0';

const MIME = {
    html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css',
    json: 'application/json', png: 'image/png', svg: 'image/svg+xml',
};

export class BlueyServer {
    constructor(faceDir, port, onClient) {
        this._faceDir = faceDir;
        this._port = port;
        this._onClient = onClient;
        this._conns = new Set();
        this._server = null;
    }

    get clients() {
        return this._conns.size;
    }

    start() {
        this._server = new Soup.Server({});
        this._server.add_websocket_handler('/ws', null, null, (_s, _m, _p, conn) => {
            this._conns.add(conn);
            conn.connect('closed', () => this._conns.delete(conn));
            this._onClient?.();
        });
        this._server.add_handler('/', (_s, msg, path) => this._serve(msg, path));
        // Localhost only: the phone reaches it through `adb reverse`, nothing on the network can.
        this._server.listen_local(this._port, Soup.ServerListenOptions.IPV4_ONLY);
    }

    broadcast(text) {
        for (const conn of this._conns) {
            if (conn.get_state() !== Soup.WebsocketState.OPEN)
                continue;
            try {
                conn.send_text(text);
            } catch (e) {
                this._conns.delete(conn);
            }
        }
    }

    _serve(msg, path) {
        if (path === '/')
            path = '/index.html';
        const file = this._faceDir.resolve_relative_path(path.replace(/^\/+/, ''));
        if (path.includes('..') || !file.has_prefix(this._faceDir) || !file.query_exists(null)) {
            msg.set_status(404, null);
            return;
        }
        try {
            const [, bytes] = file.load_contents(null);
            const ext = path.split('.').pop();
            msg.get_response_headers().append('Cache-Control', 'no-cache');
            msg.set_status(200, null);
            msg.set_response(MIME[ext] ?? 'application/octet-stream', Soup.MemoryUse.COPY, bytes);
        } catch (e) {
            msg.set_status(500, null);
        }
    }

    stop() {
        for (const conn of this._conns) {
            try {
                conn.close(Soup.WebsocketCloseCode.GOING_AWAY, null);
            } catch (e) {}
        }
        this._conns.clear();
        this._server?.disconnect();
        this._server = null;
    }
}

