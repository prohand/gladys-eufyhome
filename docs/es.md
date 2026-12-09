# EufyHome

Controle sus bombillas Lumos y enchufes inteligentes EufyHome (Anker) desde Gladys, **en su red local**: encendido/apagado, brillo, temperatura de color y color. Los mismos dispositivos que la integración `eufy` de Home Assistant, con el mismo protocolo local.

## Dispositivos compatibles

| Modelo | Dispositivo                     | Funciones en Gladys                             |
| ------ | ------------------------------- | ----------------------------------------------- |
| T1011  | Bombilla Lumos blanca           | Encendido/apagado, brillo                       |
| T1012  | Bombilla Lumos blanco regulable | Encendido/apagado, brillo, temperatura de color |
| T1013  | Bombilla Lumos de color         | Encendido/apagado, brillo, temperatura, color   |
| T1201  | Enchufe inteligente             | Encendido/apagado                               |
| T1202  | Enchufe inteligente mini        | Encendido/apagado                               |
| T1203  | Enchufe inteligente             | Encendido/apagado                               |
| T1211  | Interruptor de luz inteligente  | Encendido/apagado                               |

Los dispositivos Eufy más recientes que solo funcionan a través de la nube (y las cámaras Eufy Security) no son compatibles.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **EufyHome** y haga clic en **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

Cada dispositivo se controla directamente en su red (puerto TCP 55556) con su **código local**, un token de acceso propio de cada dispositivo que la app EufyHome no muestra. Dos formas de dárselo a la integración, combinables:

- **Cuenta EufyHome** (lo más sencillo): indique el correo y la contraseña de su app EufyHome. La integración lee una vez la lista de sus dispositivos (nombre, modelo, dirección IP, código local) y la guarda en `/data`, de modo que sigue funcionando si la nube de Eufy no está disponible. Las bombillas y los enchufes nunca se controlan a través de la nube.
- **Lista manual de dispositivos**: una entrada por dispositivo, entradas separadas por `;`, con el formato `modelo,dirección IP,código local,nombre`. Por ejemplo: `T1013,192.168.1.20,0123456789abcdef,Salón;T1201,192.168.1.30,fedcba9876543210,Cafetera`. Una entrada manual prevalece sobre la de la cuenta para el mismo dispositivo (útil para imponer una dirección).

Después:

1. Asigne una **dirección IP fija** a sus dispositivos (reserva DHCP) en su router: la integración los alcanza por su dirección.
2. Guarde la configuración y use **Comprobar los dispositivos**: el mensaje indica cuántos dispositivos respondieron.
3. Abra la pestaña **Descubrir** y añada sus dispositivos.

El **intervalo de actualización** (30 segundos por defecto) fija la frecuencia de lectura de cada dispositivo, para seguir los cambios hechos desde la app EufyHome o un interruptor de pared.

## Uso

Las bombillas aparecen como luces (encendido/apagado, control de brillo, temperatura de color y selector de color según el modelo) y los enchufes como interruptores. Un dispositivo que deja de responder se muestra como **inaccesible** en su tarjeta.

**Identificar una bombilla** (pestaña Configuración) hace parpadear tres veces la bombilla elegida y luego la deja como estaba.

## Escenas y paneles

### Disparadores de escena

- **Dispositivo EufyHome sin conexión**: una bombilla o un enchufe dejó de responder en la red local (desconectado, sin Wi-Fi, corte de luz). Filtro: el dispositivo. Variables: `device_name`, `address`.
- **Dispositivo EufyHome de nuevo en línea**: el dispositivo vuelve a responder. Mismo filtro y variables.
- **Conmutado fuera de Gladys**: una bombilla o un enchufe se encendió o apagó desde la app EufyHome, un asistente de voz o un interruptor de pared, no desde Gladys. Filtros: el dispositivo, el nuevo estado (encendido/apagado). Variables: `device_name`, `power` (`on` u `off`).

Estos eventos se detectan con las lecturas periódicas: llegan dentro del intervalo de actualización.

### Acciones de escena

- **Hacer parpadear una bombilla EufyHome**: alerta visual. Hace parpadear una bombilla de 1 a 5 veces, en color en la T1013 (rojo, naranja, verde, azul, morado, blanco o su color actual), y luego la restaura. Salida: `flashed` (falso para un enchufe).
- **Apagar todos los dispositivos EufyHome**: todos los dispositivos, solo las bombillas o solo los enchufes. Salidas: `turned_off`, `failed` (dispositivos sin respuesta).
- **Actualizar los dispositivos EufyHome**: lee ahora todos los dispositivos. Salidas: `reachable`, `unreachable`.

Encender una bombilla concreta o cambiar su brillo o color se hace con la acción estándar de Gladys «Controlar un dispositivo».

### Widget del panel

**Resumen EufyHome**: número de luces encendidas, número de dispositivos accesibles, estado de cada dispositivo (encendido con su brillo, apagado, inaccesible) y dos botones: **Actualizar** y **Apagar luces** (con confirmación).

## Solución de problemas

- **Ningún dispositivo**: complete la cuenta o la lista manual y haga clic en **Comprobar los dispositivos**.
- **Cuenta EufyHome ilegible**: revise el correo y la contraseña de la app. Los dispositivos ya leídos siguen siendo utilizables.
- **Dispositivo inaccesible**: compruebe que tiene corriente y está en la misma red que Gladys, y que su dirección IP no ha cambiado (fíjela en el router y vuelva a buscar).
- **Entradas manuales no válidas**: el mensaje indica su posición en la lista; revise el modelo, la dirección y el código.

## Privacidad

La contraseña de la cuenta y los códigos locales nunca se escriben en los registros. Los códigos locales se quedan en la integración: Gladys solo guarda una huella de ellos como identificador del dispositivo.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad de Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-eufyhome/issues).
