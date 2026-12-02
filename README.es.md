# Gladys Divia Dijon

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Español**

[![Licencia: Apache-2.0](https://img.shields.io/badge/licencia-Apache--2.0-blue.svg)](LICENSE)
[![Última versión](https://img.shields.io/github/v/release/William-De71/gladys-divia-dijon?sort=semver)](https://github.com/William-De71/gladys-divia-dijon/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-divia-dijon/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-divia-dijon/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Divia Dijon para Gladys Assistant](cover.jpg)

Integración externa de [Gladys Assistant](https://gladysassistant.com) para **Divia**, los tranvías y autobuses de Dijon y su Métropole: las próximas salidas en tus paradas, corregidas en tiempo real, con su retraso y los viajes suprimidos, con escenas y un widget de panel. Lee los datos abiertos oficiales de la red (GTFS y GTFS-RT), sin cuenta ni clave.

Documentación de usuario: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Integración comunitaria, sin relación con DiviaMobilités, Keolis Dijon ni Dijon Métropole, ni respaldada por ellos.

## Funciones

- **Un dispositivo por parada seguida** (tres en el formulario, hasta 10 más con el botón **Añadir una parada**), escrita por su nombre o un código de andén, y filtrada por **línea** y **dirección**: próxima salida, espera de las dos próximas salidas, retraso de la próxima.
- **Tiempo real**: la hora estimada y el retraso en cuanto el viaje se sigue, el horario si no (marcado como tal), los viajes suprimidos y las paradas sin servicio.
- **2 disparadores de escena**, **1 acción de escena** y **1 widget de panel** (abajo).
- **Una sola petición para todas las paradas seguidas**: el tiempo real de toda la red cada minuto por defecto (30 s a 5 min, cada 10 min de noche cuando no se anuncia nada), el horario una vez al día y solo si cambió (guardado en `/data`).
- Botones de configuración: probar la conexión, buscar una parada (códigos de andén, líneas), añadir / quitar / listar paradas, diagnóstico.
- Cuatro idiomas en todas partes: inglés, francés, alemán, español.

No disponible: el **tráfico de las líneas**. Divia no publica avisos de tráfico en datos abiertos (ninguna alerta en su flujo GTFS-RT).

## Funcionamiento

![Arquitectura: Gladys habla con el contenedor de la integración, que lee los datos abiertos de Divia por internet (ilustración)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[contenedor gladys-divia-dijon]
  I -->|HTTPS, sin clave| C[www.data.gouv.fr<br/>zip GTFS]
  I -->|HTTPS, sin clave| A[proxy.transport.data.gouv.fr<br/>GTFS-RT, actualizaciones de viajes]
  I --- D[(/data<br/>zip del horario, líneas, paradas, eventos vistos)]
```

Al arrancar, la integración descarga el horario (zip GTFS, 7,5 MB) y lo guarda en `/data`; los días siguientes lo vuelve a pedir con `If-Modified-Since` y solo descarga un zip nuevo. Lee las líneas (`routes.txt`) y agrupa los andenes de un mismo nombre en un mismo lugar en una parada (`stops.txt`: «Darcy» reúne los andenes de las dos líneas de tranvía y de los autobuses; el mismo nombre a 500 m o más es otra parada). Después resuelve lo que escribiste: «tram 1» es la línea `T1`, «Liane 5» la línea `L5`, «Corol» la línea `CO`, «darcy» la parada Darcy, «1462» la parada de ese andén. Las lanzaderas del personal y los viajes sin pasajeros se dejan fuera. Del zip extrae las salidas de las paradas seguidas durante ocho días (`stop_times.txt` se descomprime en flujo y se lee línea a línea, sin guardar nunca sus 44 MB en memoria). Con su propio temporizador lee las actualizaciones de viajes de toda la red (una petición sea cual sea el número de paradas) y corrige cada salida de su viaje con la estimación del andén. Cada lectura se compara con la anterior para lanzar los disparadores de escena.

```mermaid
sequenceDiagram
  participant U as Usuario
  participant G as Gladys
  participant I as Integración
  participant A as Datos abiertos de Divia
  I->>A: zip GTFS (una vez al día, If-Modified-Since)
  I->>G: dispositivos descubiertos (paradas)
  U->>G: crea «Divia Darcy (T1 → QUETIGNY Centre)»
  G->>I: device-created
  loop cada minuto
    I->>A: actualizaciones de viajes (toda la red)
    A-->>I: flujo GTFS-RT
    I->>G: estados (próxima salida, esperas, retraso)
    I->>G: eventos de escena (salida en breve, suprimida)
  end
  G->>I: widget-get / acción de escena
  I-->>G: contenido de la última lectura (releída si tiene más de 90 s)
```

### Transporte

Solo nube (`"transports": ["cloud"]`): el catálogo muestra la insignia de nube. La integración contacta con `www.data.gouv.fr` (y `static.data.gouv.fr`) para el horario y `proxy.transport.data.gouv.fr` para el tiempo real: la plataforma nacional de datos abiertos de transporte. No hay alternativa local, así que no hay botón «Preferir la conexión local».

## Dispositivos y funciones

| Dispositivo      | Función                      | Categoría / tipo       | Valores                                            |
| ---------------- | ---------------------------- | ---------------------- | -------------------------------------------------- |
| Divia \<parada\> | Próximo paso                 | `text` / `text`        | «T1 → QUETIGNY Centre · 3 min (+2 min de retraso)» |
| Divia \<parada\> | Espera, espera del siguiente | `duration` / `integer` | 0 … 180 min                                        |
| Divia \<parada\> | Retraso del próximo paso     | `duration` / `integer` | 0 … 120 min                                        |

Sin salida en las tres horas siguientes, la parada muestra la primera salida de la mañana; el retraso solo se publica para una salida seguida en tiempo real (una salida anunciada antes cuenta 0).

## Disparadores, acciones y widgets

![El widget de salidas: una parada, y varias paradas en una lista (ilustración generada, no una captura de pantalla)](docs/assets/widgets.es.png)

**Disparadores de escena** (una vez por transición; la primera lectura sirve de referencia y no dispara nada):

- **Salida en breve**: una salida en una parada seguida sale dentro de 2, 3, 5, 10, 15 o 20 minutos, sobre su estimación en tiempo real. Filtros: parada, minutos.
- **Salida suprimida**: un viaje de la próxima hora en una parada seguida está suprimido o no le da servicio. Filtro: parada.

**Acción de escena**: **próximas salidas** de una parada (línea, destino, espera, hora, tiempo real o no, retraso, la siguiente, una frase).

**Widget**: **Salidas Divia** (una parada seguida, varias en una lista, o cualquier parada escrita en los ajustes).

Ejemplos:

- Cuando **el tranvía T1 hacia Quetigny sale de Darcy dentro de 5 minutos** → encender en verde la lámpara de la entrada.
- Cuando **se suprime una salida de tu parada** → enviar `{{triggerEvent.data.summary}}` a tu teléfono.
- Cada día laborable a las 7:30 → **leer las próximas salidas** de tu parada y hacer que el altavoz de la cocina diga el `summary`.

## Requisitos

- Gladys Assistant **5.3.0** o posterior (widgets y disparadores de escena de las integraciones externas, palabras clave y países del catálogo de Gladys 5.3). Las instancias más antiguas no pueden instalar la integración.
- Nada más: los datos abiertos de Divia no piden cuenta ni clave.

## Instalación

- **Desde la tienda** de Gladys (Integraciones → Integraciones externas), en un clic, una vez indexada.
- **Desde la URL del repositorio**: `https://github.com/William-De71/gladys-divia-dijon`.
- **Modo desarrollador**: construye la imagen en local (`docker build -t gladys-divia-dijon .`) e instálala desde Gladys.

## Configuración

| Campo                   | Descripción                                                                                   |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| Parada (1 a 3)          | Un nombre tal como aparece en la parada («Darcy», «Foch Gare») o un código de andén («1462»). |
| Línea                   | «T1», «tram 2», «L5», «Corol», «12». Vacío: todas las líneas de la parada.                    |
| Dirección               | Palabras del destino: «Quetigny», «Chenôve \| Valmy». Vacío: los dos.                         |
| Lectura del tiempo real | 30 s, 1 min (por defecto), 2 min o 5 min.                                                     |
| Idioma de los textos    | Nombres de los dispositivos, resúmenes y salidas de las escenas.                              |

Botones: **Probar la conexión**, **Buscar una parada** (códigos de andén y líneas de cada parada encontrada), **Añadir una parada**, **Quitar una parada**, **Listar las paradas** (las paradas más allá de las tres del formulario, guardadas en la configuración de Gladys) y **Diagnóstico** (escribe las paradas, el horario guardado, las últimas salidas, los errores y las peticiones en la pestaña Registros).

## Uso

1. Escribe de una a tres paradas — más con **Añadir una parada** — (con su línea y su dirección si quieres) y guarda.
2. En la pestaña **Descubrir**, crea los dispositivos «Divia …».
3. Añade el widget **Salidas Divia** a un panel y crea escenas con los disparadores de arriba.

## Desarrollo

```bash
npm install
npm test                       # node --test, nunca toca la red
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg desde docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next
```

En local, el SDK lee `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` y `GLADYS_INTEGRATION_SELECTOR`; `DIVIA_GTFS_URL` y `DIVIA_TRIP_UPDATES_URL` dirigen la integración a otros flujos (un simulador); `DEBUG=gladys-integration-sdk` muestra los registros del SDK y comprueba cada contenido de widget. Las pruebas usan datos abiertos reales de Divia, reducidos (`test/fixtures/`, Licence Ouverte 2.0): `test/helpers/fixtures.js` construye el zip y codifica los flujos. Las reglas del proyecto están en [CLAUDE.md](CLAUDE.md).

## Proceso de release

![Pipeline de release (ilustración)](docs/assets/release-pipeline.svg)

Cada fusión en `main` lanza la CI y luego calcula la versión según los [Conventional Commits](https://www.conventionalcommits.org/) desde la última etiqueta: `feat` → menor, `fix` / `perf` → parche, `!` o `BREAKING CHANGE` → mayor (una menor antes de 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` solos no publican nada. Se genera la sección del changelog, se sube la etiqueta, se construye la imagen multiarquitectura, luego `main` recibe el commit de release, se crea la GitHub Release y un último job comprueba la imagen pública, el validador de la tienda y el topic.

- El título del pull request se convierte en el commit squash y luego en la línea del changelog: escríbelo en inglés, para el usuario (`pr-title.yml` lo comprueba). No edites nunca `CHANGELOG.md` a mano.
- La 1.0.0 es una decisión: Actions → Release → Run workflow con `release-as: 1.0.0`. `dry-run` muestra la versión y las notas sin publicar nada.
- **Rama protegida**: unos rulesets exigen una pull request en `main` y bloquean las etiquetas `v*`; solo pasan el mantenedor y las deploy keys. La publicación hace push con la deploy key del entorno `release` (secreto `RELEASE_DEPLOY_KEY`, solo `main`): una ejecución lanzada desde otra rama nunca la obtiene. `build.yml` y `github-release.yml` no arrancan con una etiqueta: la publicación los llama, o lánzelos a mano (Actions → Run workflow, con `version` para la imagen) para terminar una publicación.
- Tras la primera release, haz público el paquete `ghcr.io` (Package settings → Change visibility); si no, Gladys no puede descargarlo.

## Solución de problemas

Consulta [docs/es.md](docs/es.md#solución-de-problemas). Informa de los problemas con las versiones de Gladys y de la integración, la parada afectada y las líneas del botón **Diagnóstico**.

## Contribuir

Issues y pull requests bienvenidos. Ejecuta `npm run format:check && npm run lint && npm test` antes de abrir un pull request, y mantén sin cambios todos los identificadores externos y claves guardadas (ver [CLAUDE.md](CLAUDE.md)).

## Seguridad

Consulta [SECURITY.md](SECURITY.md): informa de las vulnerabilidades en privado. La integración no necesita ningún secreto: solo lee datos abiertos públicos, y se ejecuta en solo lectura, con un usuario sin privilegios de root, en su contenedor.

## Capturas por venir

Las imágenes de arriba son ilustraciones, no capturas de pantalla. Las capturas reales irán en `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Licencia

[Licencia Apache 2.0](LICENSE) — ver también [NOTICE](NOTICE). El horario y el tiempo real son datos abiertos de DiviaMobilités (Dijon Métropole) bajo la [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/): los widgets muestran la fuente y la hora de cada lectura. Gracias a la documentación y al SDK de Gladys, y a Dijon Métropole y DiviaMobilités por publicar estos datos en tiempo real.
