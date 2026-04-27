# Análisis técnico — context-timeline (davila7)

> Auditoría y disección de la herramienta para adaptarla y mejorarla.
> Versión analizada: commit principal de `davila7/claude-code-templates`, abril 2026.
> Archivos: `context-timeline.json` (49 LOC) + `context-timeline.py` (1186 LOC).

## TL;DR

Hook de monitoring para Claude Code que renderiza un **timeline visual** de la sesión: contexto consumido en tiempo real, subagentes corriendo en paralelo, tool calls coloreados por tipo. Backend Python stdlib (cero dependencias) + frontend HTML/CSS/SVG **embedded en un string** dentro del .py. Daemon HTTP local en `127.0.0.1:7878` con SSE para updates push.

**Vale la pena hackearla** porque: el backend es limpio, el modelo de datos está bien pensado, y la UI es lo más fácil de modernizar. Lo más hacky es tener 522 líneas de HTML/CSS/JS dentro de un string Python.

---

## Arquitectura

```
┌─────────────────────────────────────────────────────────────┐
│ Claude Code (proceso padre)                                 │
│                                                             │
│ Hooks ─────► python3 context-timeline.py --event PreToolUse │
│              │                          --event PostToolUse │
│              │                          --event Stop        │
│              │                          --server-start      │
│              ▼                                              │
│      ┌───────────────┐    POST /event   ┌──────────────────┐│
│      │ Hook process  │ ───────────────► │ Daemon (port 7878)│
│      │ (one-shot)    │                  │ ThreadingHTTPSrv │
│      └───────────────┘                  └──────────────────┘│
│              │                                  │           │
│              ▼ WAL                              ▼ lee       │
│  ~/.claude/state/context-timeline/      ~/.claude/projects/ │
│    └─ events/<sid>.jsonl                  └─ <cwd>/<sid>.jsonl│
│    └─ server.{pid,port,log}               └─ <cwd>/<sid>/  │
│    └─ sessions.json                          subagents/    │
│                                                             │
│      Browser ──── GET / + SSE /api/stream ──► Daemon        │
└─────────────────────────────────────────────────────────────┘
```

### Flujo de datos
1. `SessionStart` hook → spawnea daemon HTTP (double-fork en Unix, DETACHED en Windows) y abre browser.
2. Cada `PreToolUse`/`PostToolUse`/`Stop` → invoca el script en modo `--event` que escribe WAL local + POST a `/event` del daemon.
3. El daemon NO recibe los datos de los eventos — solo los usa como *trigger* para invalidar cache. Los datos reales los lee directamente de los `.jsonl` que Claude Code escribe en `~/.claude/projects/`.
4. El frontend abre EventSource (`/api/stream?session=X`) y recibe `{type:"refresh"}` push.
5. Tras cada refresh, frontend hace `GET /api/state?session=X` y re-renderiza el SVG.

---

## Estructura del .py por secciones

| Sección | Líneas | Función | Notas |
|---|---|---|---|
| Constants | 28-37 | DEFAULT_PORT=7878, CONTEXT_LIMIT=200_000, WATCHDOG=3600s | ⚠️ CONTEXT_LIMIT hardcoded — no detecta Opus 1M |
| Path helpers | 37-64 | Localiza `~/.claude/projects/<cwd>/<sid>.jsonl` | `_encode_cwd`: `/` → `-` |
| Pid file | 64-91 | Single-instance daemon | Correcto, manejo OSError |
| Port picking | 91-116 | Auto-fallback 7878→7888 | Override con `CONTEXT_TIMELINE_PORT` |
| Session registry | 116-156 | `sessions.json` con metadata | |
| **`_Tail` reader** | 156-183 | **Lectura incremental** del JSONL por offsets | Eficiente, no relee todo |
| **`_Builder` state** | 183-334 | **Parseo de eventos a state** | Corazón de la lógica |
| Global state | 334-371 | `_cache`, `_sse`, `_sessions` (con locks) | Threading-safe |
| Background threads | 371-407 | `_wal_reaper`, `_watchdog` (1h) | Polling 0.5s |
| **HTML embedded** | 407-929 | **522 líneas de HTML/CSS/JS** en string | 🔥 El gran problema de mantenibilidad |
| HTTP handler | 929-1037 | GET /, /api/{state,stream,sessions}; POST /event | CORS `*` ⚠️ |
| Server process | 1037-1078 | Daemonización fork+setsid / DETACHED | OK cross-platform |
| Modes | 1078-1164 | argparse: server-start, event, shutdown, run-server | Limpio |

---

## Modelo de datos (state)

```python
{
  "session_id": "...",
  "started_at": 1234567890.123,
  "main": {
    "id": "main",
    "context": {
      "input_tokens": N,
      "output_tokens": N,
      "cache_read_input_tokens": N,
      "cache_creation_input_tokens": N,
      "total_used": N
    },
    "nodes": [
      {
        "uuid": "tool_use_id",
        "ts": ...,
        "tool_name": "Bash",
        "tool_input_summary": "ls -la",  # truncado a 200 chars
        "duration_ms": ...,
        "status": "ok|error|pending",
        "result_summary": "..."
      }
    ]
  },
  "subagents": {
    "agent-xxx": { ... },
    "agent-yyy": { ... }
  },
  "context_window": {
    "input_tokens": ..., "output_tokens": ...,
    "cache_read_input_tokens": ..., "cache_creation_input_tokens": ...,
    "total_used": ..., "limit": 200_000,
    "last_update_ts": ...
  },
  "edges": [
    {"from_node": "uuid_de_Task", "to_agent": "agent-xxx", "ts": ...}
  ],
  "version": 47
}
```

`edges` resuelve la relación Task→subagente: cuando el main hace `Task(...)`, se añade un edge con `to_agent: None`. Cuando aparece un nuevo `agent-*.jsonl`, se asigna al edge pendiente más antiguo.

---

## Lo que está bien

| Punto | Por qué importa |
|---|---|
| **Cero dependencias** (solo stdlib) | Portable, no hace falta `pip install`, sin supply-chain risk |
| **Lectura incremental** del JSONL | Escala con sesiones largas |
| **WAL antes del POST** | Si daemon cae, no se pierden eventos |
| **Single-instance daemon** vía pid file | No spawnea múltiples |
| **SSE para tiempo real** | Sin polling masivo del cliente |
| **CSS variables** + dark theme nativo | Fácil de re-tematizar |
| **SVG nativo** (no canvas) | Selectable, accesible, exportable |
| **Auto-shutdown 1h** | No deja zombi para siempre |

---

## Lo que se puede mejorar

### 🔴 Críticas / bloqueantes
1. **HTML/CSS/JS embebido en string Python** (522 LOC). Imposible de mantener, sin syntax highlighting, sin formatter, sin linter. **Solución**: separar en archivos `static/index.html`, `static/app.js`, `static/style.css` y servirlos desde el daemon (FileServer). Mantiene el zero-deps.

2. **`CONTEXT_LIMIT = 200_000` hardcoded**. Tu Opus 4.7 1M tendría 1_000_000 y se vería siempre al 20%. **Solución**: detectar el modelo desde el último mensaje `assistant` del JSONL (campo `model`), mapear a límite real.

3. **No diferencia tokens forkeados de blanks**. Ahora que existe `/fork`, el grafo debería marcar visualmente qué subagentes son forks (heredan contexto) y cuáles blank (efímeros). El JSONL probablemente tiene esa info en el meta del agente.

### 🟡 Mejoras de UX
4. **No hay alertas / push** cuando contexto > 70% (el threshold de tu regla CLAUDE.md). **Solución Mac**: `osascript -e 'display notification ...'` desde el watchdog cuando `total_used / limit > .7`.

5. **No persiste history multi-sesión**. Solo ves la sesión actual. **Solución**: añadir vista `/sessions` con histórico de sesiones cerradas, gráfica de tokens/día.

6. **No hay export**. Sería útil exportar el SVG/JSON de una sesión para post-mortem. **Solución**: endpoint `/api/export/<sid>?format=svg|json|md`.

7. **Auto-abre browser cada SessionStart**. Molesto si abres Claude Code 30 veces al día. Mitigable con `CONTEXT_TIMELINE_NO_BROWSER=1`, pero entonces el dashboard es invisible. **Solución**: status-line de Claude Code con un link clickable, abrir solo on demand.

8. **CSS no responsive**: el sidebar de 320px en pantallas pequeñas (laptop modo café) come la mitad de la vista.

### 🟢 Refactors / extensibilidad
9. **No hay tests**. Es factible añadir `pytest` para `_Builder.update()` con fixtures de JSONL.

10. **Plugin system**: el modelo actual no permite añadir métricas custom (ej: "tokens del último compact", "ratio cache hit"). Una API estable + carpeta `plugins/` permitiría que extiendas sin tocar el core.

11. **No hay CLI commands útiles**. Solo `--shutdown`. Faltarían: `--status`, `--tail`, `--export <sid>`, `--prune` (limpiar WAL antiguos).

12. **Watchdog poll 60s + WAL reaper poll 0.5s**. El reaper a 500ms cuando no hay actividad es desperdicio. Usar `inotify`/`fswatch` (Mac: `kqueue`) sería mejor — pero añade dependencia.

### ⚪ Seguridad (riesgo bajo, vale revisarlo)
13. **CORS `Access-Control-Allow-Origin: *`** en endpoints API. Cualquier web abierta en tu Chrome puede leer `localhost:7878/api/state?session=X`. Riesgo bajo en máquina personal pero gratuito de arreglar: limitar a `Origin: http://127.0.0.1:7878` o exigir token en cookie.

14. **No hay autenticación**. En Mac con cuentas separadas, otro user de la máquina podría leer tus transcripts vía `localhost:7878`. Mitigable con un token random escrito en `~/.claude/state/context-timeline/server.token` y exigido en header.

---

## Roadmap sugerido para tu fork

Si fueses a invertir tiempo, este sería el orden de mayor ROI:

| Fase | Esfuerzo | Impacto | Tareas |
|---|---|---|---|
| **1. Fundamentos** | 1 día | 🟢🟢🟢 | Separar HTML/CSS/JS a archivos, detección de modelo→limit dinámico, refactor del state-builder en módulos |
| **2. Fork-aware** | 0.5 día | 🟢🟢🟢 | Marcar visualmente subagentes forkeados vs blank, mostrar prompt-cache savings |
| **3. UX Mac-native** | 0.5 día | 🟢🟢 | Notificaciones osascript en threshold, badge en menubar (con `rumps` o swift app embedded) |
| **4. History** | 1 día | 🟢🟢 | Vista multi-sesión, gráfica diaria, search por session_id/cwd |
| **5. Export** | 0.5 día | 🟢 | SVG/JSON/Markdown export endpoint |
| **6. Plugin API** | 1 día | 🟢 | Carpeta `~/.claude/state/context-timeline/plugins/`, autoload de `*.py` con métricas custom |

**Total estimado**: ~5 días de trabajo dirigido para una versión "tu propia" sustancialmente superior.

---

## Decisiones que tomar antes de tocar código

1. **¿Mantener cero dependencias?** Pro: portable. Contra: te limita en UI (sin React/Svelte/Tailwind, sin pytest sin pip). Recomendación: backend stdlib, frontend con un build step opcional.

2. **¿Fork de davila7 o reescritura desde cero?** El backend es ~600 LOC útiles, no es enorme. Reescribir te liberaría de la licencia (verificar) y te daría arquitectura tuya. Forkear es más rápido pero arrastras decisiones.

3. **¿UI dashboard o status-line?** El dashboard es bonito pero requiere ventana abierta. Una status-line (debajo del prompt en Claude Code) te da el 80% del valor con el 5% de la complejidad. Quizás los dos: status-line por defecto + dashboard on-demand.

4. **¿Solo Claude Code o multi-tool?** Si añades soporte para Cursor/Aider/Cline, multiplicas la audiencia pero también la complejidad.

---

## Próximos pasos sugeridos

1. Verifica la licencia de `davila7/claude-code-templates` (probablemente MIT, pero confirma).
2. Decide fork vs reescritura.
3. Si forkeas: clona el repo entero (no solo los 2 files), explora qué otros hooks tiene en `monitoring/` para ver si hay material reusable.
4. Crea un proyecto en `~/Desarrollo/<tu-nombre>-<uuid5>/` con tu nomenclatura.

(Análisis generado el 2026-04-27 desde el binario y código auditados)
