# NOTUM — Producción

Cómo se instala, se actualiza, se copia y se recupera. Los archivos están en [`despliegue/`](../despliegue).

## 1. Preparar el servidor, una vez

1. VPS con Debian 13 o Ubuntu 24.04, con el dominio apuntando a él. Para el piloto, 4 núcleos y 16 GB. Con 1 núcleo y 4 GB funciona para probar: bajar `MEMORIA_APP` y `MEMORIA_GOTENBERG` como indica [`env.ejemplo`](../despliegue/env.ejemplo). Abrir solo los puertos 22, 80 y 443 en el panel del proveedor.
2. Como `root`:

   ```sh
   apt update && apt -y upgrade && apt -y install unattended-upgrades docker.io docker-compose-v2   # en Debian: docker-compose
   adduser --disabled-password --gecos "" notum && usermod -aG docker notum
   install -d -m 700 -o notum -g notum /home/notum/.ssh /srv/notum
   # Pegar la llave pública de quien administra y la de despliegue en /home/notum/.ssh/authorized_keys
   printf 'PasswordAuthentication no\nPermitRootLogin no\n' > /etc/ssh/sshd_config.d/10-notum.conf
   systemctl restart ssh
   ```

   Antes de cerrar esa sesión, comprobar en otra que `ssh notum@servidor` entra y que la cuenta de administración con `sudo` también.
   Reiniciar y comprobar `getent hosts debian.org`. En la Debian de server4you, `dhcpcd` deja `/etc/resolv.conf` sin DNS al reiniciar, y sin él no llegan los parches: escribir los `nameserver` en `/etc/resolv.conf.tail`.
3. Cloudflare R2 (sin él, solo para probar: ver el final de esta sección), con jurisdicción **us** (no se puede cambiar después): `notum` para los archivos y `notum-copias` para las copias, con una credencial de lectura y escritura limitada a esos dos. En `notum-copias`: bloqueo de borrado de 30 días y eliminación a los 31, para todo el bucket.
4. En tu equipo, `age-keygen -o llave-copias.txt`. **Esa llave privada se guarda fuera del servidor, en dos lugares: sin ella las copias no se abren.** Al servidor va solo la pública.
5. Crear `/srv/notum/.env` a partir de [`env.ejemplo`](../despliegue/env.ejemplo), con permisos 600. Guardar `CLAVE_MAESTRA` junto a la llave privada.
6. En GitHub, *Settings → Environments → produccion*: exigir aprobación y crear los secretos `SSH_SERVIDOR` (dirección), `SSH_LLAVE` (llave privada de despliegue) y `SSH_KNOWN_HOSTS` (lo que muestra `ssh-keyscan servidor`, comparado con la huella que da el panel).

**Sin R2 todavía.** `env.ejemplo` trae los tres valores que guardan archivos y copias en el mismo servidor. Sirve para probar con documentos ficticios. No para expedientes reales: si se pierde el servidor, se pierden también las copias, y no hay bloqueo de borrado.

## 2. Poner una versión en servicio

```sh
git tag v1 && git push origin v1
gh workflow run desplegar.yml -f etiqueta=v1
```

Construye las imágenes, hace una copia, migra con el rol dueño y actualiza. **Sin GitHub,** o con una conexión lenta, las imágenes se construyen en el servidor y solo viaja el código. `notum` es el nombre del servidor en la configuración de SSH:

```sh
git archive v1 | gzip | ssh notum 'rm -rf ~/fuente && mkdir ~/fuente && tar xz -C ~/fuente'
ssh notum 'cd ~/fuente && docker build --target app --build-arg VERSION=v1 -t notum-app:v1 . && docker build --target copias -t notum-copias:v1 .'
ssh notum 'cp ~/fuente/despliegue/compose.prod.yaml ~/fuente/despliegue/Caddyfile ~/fuente/despliegue/*.sh /srv/notum/ && sh /srv/notum/desplegar.sh v1'
```

**Volver atrás:** lo mismo con la etiqueta anterior; las migraciones solo agregan.

La primera vez, crear a quien administra: `docker compose -f compose.prod.yaml exec app node src/api/admin.ts "Nombre Apellido" correo`.

## 3. Copias

Cada noche a las 2:15 (Colombia) la base sale cifrada hacia `notum-copias/base/`. Los documentos subidos no tienen copia. Cada expediente eliminado se anota en `notum-copias/eliminados/`, solo con identificadores.

**Restaurar**, desde tu equipo, con la copia ya descargada de R2:

```sh
age --decrypt --identity llave-copias.txt notum-AAAA-MM-DD….dump.age | ssh notum@servidor sh /srv/notum/restaurar.sh
```

La base actual solo se reemplaza si la copia se restauró completa. Antes de abrir el servicio se repiten las eliminaciones posteriores a la copia, se purga lo vencido y se cierran las sesiones. Al final sale la lista de accesos activos: los que se revocaron después de la copia vuelven activos y hay que revocarlos otra vez, igual que las notarías suspendidas. En un servidor nuevo: §1, §2 y después restaurar, con la misma `CLAVE_MAESTRA`.

**Ensayarlo** antes del piloto y cada tres meses.

## Cada año: las tarifas

La Superintendencia publica la resolución de tarifas notariales hacia el 20 de enero y rige desde febrero. Hasta entonces la pestaña Tarifa avisa que los valores son del año anterior. Al salir: cambiar los valores, `resolucion`, `enlace` y `anio` en [`tarifas.yaml`](../catalogo/tarifas.yaml), revisar si cambió algún artículo, ajustar las pruebas de `liquidar` y desplegar.

## 4. Alertas

| Qué | Dónde | Configuración |
|---|---|---|
| El servicio no responde | UptimeRobot | `https://dominio/api/salud` cada 5 minutos: comprueba también la base y los archivos |
| No se hizo la copia | Healthchecks.io | Periodo 1 día, espera 2 horas. Su dirección va en `AVISO_COPIA` |
| No corrió la purga | Healthchecks.io | Periodo 1 hora, espera 1 hora. Su dirección va en `AVISO_PURGA` |

Los registros (`docker compose -f compose.prod.yaml logs app`) no llevan datos personales.
