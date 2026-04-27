# claude-context-monitoring-tool

Visualizador en tiempo real del contexto y los subagentes de Claude Code.

Hook que arranca un daemon HTTP local en `http://127.0.0.1:7878` con un timeline vertical estilo *git-graph*: una columna por agente (main + subagentes ramificando desde su llamada `Task`), tool calls coloreados por tipo (Bash, Read, Edit/Write, Grep/Glob, Task, Web…) y una barra del context window con desglose `cache_read` / `cache_creation` / `input` / `output`.

Cero dependencias externas: solo Python stdlib y un frontend HTML/CSS/SVG estático.

## Origen

Trabajo derivado del componente [`monitoring/context-timeline`](https://github.com/davila7/claude-code-templates/tree/main/cli-tool/components/hooks/monitoring) de [`davila7/claude-code-templates`](https://github.com/davila7/claude-code-templates) (MIT). El upstream contiene la implementación original de Daniel "San" Ávila, que se mantiene en `upstream/` como referencia inmutable.

## Diferencias respecto al upstream

- **Detección dinámica del límite del context window** (en upstream está hardcoded a 200 000 tokens). Ahora lee el modelo activo de `~/.claude/settings.json` (o el del proyecto) y aplica el límite correcto según el sufijo:
  - `[1m]` / `[1000k]` → 1 000 000 tokens (Opus 4.7 1M)
  - `[200k]` o sin sufijo → 200 000 tokens
  - Override manual con `CONTEXT_TIMELINE_LIMIT=N`
- **Frontend separado del backend**: las 522 líneas de HTML/CSS/JS que vivían dentro de un string Python ahora están en `static/` y son editables con sintax highlighting. El daemon las sirve con `Content-Type` correcto y `Cache-Control`.
- Estos dos cambios reducen `context-timeline.py` de 1186 a 749 LOC.

La fix del modelo dinámico se ha propuesto al upstream en el [PR #548](https://github.com/davila7/claude-code-templates/pull/548).

## Cómo se ve

![Dashboard renderizando una sesión real con Opus 4.7 1M](screenshot-after-refactor.png)

## Instalación

Como hook de un proyecto:

```bash
mkdir -p .claude/hooks/static
cp context-timeline.py .claude/hooks/
cp -r static .claude/hooks/
cat context-timeline.json   # registra los 4 hooks (SessionStart, PreToolUse, PostToolUse, Stop)
```

Como hook global (todas las sesiones del Mac):

```bash
mkdir -p ~/.claude/hooks/static
cp context-timeline.py ~/.claude/hooks/
cp -r static ~/.claude/hooks/
# Registrar los hooks en ~/.claude/settings.json apuntando a $HOME/.claude/hooks/context-timeline.py
```

El daemon arranca solo en `SessionStart`, escucha en `127.0.0.1:7878` (auto-fallback 7879-7888) y se apaga tras 1 hora sin actividad.

## Variables de entorno

| Variable | Efecto |
|---|---|
| `CONTEXT_TIMELINE_PORT=N` | Fuerza puerto del daemon |
| `CONTEXT_TIMELINE_NO_BROWSER=1` | No abre el navegador en `SessionStart` (útil si abres Claude Code muy a menudo) |
| `CONTEXT_TIMELINE_LIMIT=N` | Override manual del límite del context window |

## Modos

```bash
python3 context-timeline.py --shutdown    # Apagar daemon
python3 context-timeline.py --server-start < payload.json   # Arrancar daemon
```

## Licencia

MIT, con doble atribución a Daniel "San" Ávila (obra original) y Mario Hernández (modificaciones).
