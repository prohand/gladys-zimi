# Zimi

Controle sus dispositivos [Zimi](https://zimi.life/) desde Gladys, **en local**: la integración se comunica con el Zimi Cloud Connect a través de la red de su casa, sin pasar por la nube. Los cambios de estado (interruptor de pared, aplicación Zimi, Gladys) aparecen al instante.

## Requisitos

- Un **Zimi Cloud Connect**, ya configurado con sus dispositivos en la aplicación Zimi.
- Gladys en la misma red local que el Cloud Connect.
- Gladys 5.3 o posterior.

El Zimi Matter Connect no es compatible.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Zimi** y haga clic en **Instalar**. La pantalla de instalación pide permitir que Gladys difunda la solicitud de descubrimiento Zimi en su red (puertos UDP 5001 y 5002): acéptelo para encontrar el Cloud Connect automáticamente.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

Abra la pestaña **Configuración** de la integración:

- **Dirección IP del Cloud Connect**: déjela vacía para encontrar el Cloud Connect automáticamente en su red. Si no se encuentra (varias redes, VLAN…), introduzca su dirección IP: su router la muestra entre los dispositivos conectados. Reserve una IP fija en su router para que no cambie.
- **Puerto**: mantenga **5003**, el puerto de la API local del Cloud Connect.

Guarde: la integración se conecta y muestra su estado. Dos botones ayudan:

- **Buscar Cloud Connect en la red** muestra los controladores que respondieron, con su dirección.
- **Probar la conexión** se conecta de inmediato e indica cuántos dispositivos se encontraron.

Después abra la pestaña **Descubrimiento** y añada los dispositivos que desee.

## Dispositivos compatibles

| Producto Zimi            | Dispositivos en Gladys                                                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Light Dimmer Switch      | 1 luz: encendido/apagado y brillo                                                                                               |
| Multi Dimmer Switch      | 1 luz (2 botones) o 2 luces (4 botones): encendido/apagado y brillo                                                             |
| Multi-Purpose Switch     | 1 a 4 interruptores: encendido/apagado                                                                                          |
| Power Point              | 2 enchufes: encendido/apagado                                                                                                   |
| Fan and Light Controller | 1 ventilador (encendido/apagado, velocidad 1 a 7) y 1 interruptor                                                               |
| Blind Controller         | 1 persiana: abrir, cerrar, detener, posición                                                                                    |
| Garage Door Controller   | 1 persiana (abrir, cerrar, posición) y sus sensores: temperatura y humedad del garaje, temperatura exterior, batería del sensor |

Un interruptor genérico aparece como interruptor, no como luz: elija su habitación y úselo como cualquier otro interruptor.

## Uso

Los dispositivos funcionan como cualquier dispositivo de Gladys: paneles, escenas, asistente de voz. El nombre del dispositivo es su nombre Zimi seguido de su habitación Zimi. Un dispositivo que sale de la red Zimi (corte, avería) muestra una insignia «inalcanzable».

## Escenas y paneles

**Disparadores**

- **Dispositivo Zimi desconectado o de vuelta**: un dispositivo salió de la red mallada Zimi, o volvió a ella. Filtre por dispositivo y por estado; la escena recibe el nombre del dispositivo, su habitación Zimi y el estado (`offline` / `online`).
- **Conexión con el Cloud Connect perdida o restablecida**: Gladys perdió el enlace con el Cloud Connect, o lo recuperó. La escena recibe el estado (`disconnected` / `connected`) y la dirección.

**Acciones**

- **Accionar un grupo de dispositivos Zimi**: enciende o apaga todas las luces, enchufes o ventiladores (persianas y puertas de garaje: abre o cierra), en una habitación Zimi o en todas. Devuelve el número de dispositivos accionados.
- **Atenuar progresivamente un regulador Zimi**: el regulador se desliza solo hasta el brillo durante el tiempo elegido (despertador de luz). Devuelve el brillo objetivo.
- **Actualizar los estados Zimi**: vuelve a leer todos los estados y devuelve el número de dispositivos y de dispositivos desconectados.

**Widget del panel**

- **Resumen Zimi**: el enlace con el Cloud Connect, el número de dispositivos, de encendidos, de desconectados y de persianas abiertas, con dos botones: **Apagar todo** (con confirmación) y **Actualizar**.

## Solución de problemas

- **«El Cloud Connect rechazó la conexión»**: el Cloud Connect limita el número de conexiones en pocos minutos. Espere 5 minutos y vuelva a guardar la configuración.
- **Cloud Connect no encontrado**: introduzca su dirección IP a mano.
- **¿Renombró un dispositivo en la aplicación Zimi?** Gladys conserva el nombre que usted le dio: renómbrelo también en Gladys. Un dispositivo añadido en la aplicación Zimi aparece en la pestaña Descubrimiento en cuanto la integración se reconecta al Cloud Connect: si no, reinicie la integración.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-zimi/issues).
