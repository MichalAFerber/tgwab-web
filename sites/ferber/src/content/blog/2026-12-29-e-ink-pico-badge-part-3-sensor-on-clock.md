---
title: "E-Ink Pico Badge, Part 3: Putting the Sensor on the Clock"
description: "The e-ink clock footer now shows live temperature and humidity from the wireless Pico. Part 3 of 5: UDP, a frozen clock, and a steady room."
tags: [raspberry-pi, pico, e-ink, udp, micropython, maker, how-to, e-ink-pico-badge]
thumbnail-img: /assets/img/inky-badge-part-3-sensor-on-badge.webp
---

![The Inky Pack clock at 6:12 PM with Michal Ferber / TechGuyWithABeard on the left and 73.0°F / 55% on the right](/assets/img/inky-badge-part-3-sensor-on-badge.webp)

# E-Ink Pico Badge, Part 3: Putting the Sensor on the Clock

[**Part 1**](/2026-12-15-e-ink-pico-badge-part-1-clock-name-badge/) was the clock and name badge. [**Part 2**](/2026-12-22-e-ink-pico-badge-part-2-wireless-sensor/) was the Pico 2 W and DHT22 sending temperature and humidity over Wi-Fi. This is the join: the display Pico listens for those packets and puts the readings in the footer of the clock page.

The finished screen looks like the photo above. Big time and date in the middle. My name and brand on the left. Temperature in °F and humidity on the right. If nothing arrives for five minutes, those numbers become `--°F` and `--%`.

> **E-Ink Pico Badge: the five parts**
>
> 1. [Part 1: Building the Clock and Name Badge](/2026-12-15-e-ink-pico-badge-part-1-clock-name-badge/). The clock and name badge on a Pico W with a Pimoroni Pico Inky Pack.
> 2. [Part 2: Building the Wireless Sensor](/2026-12-22-e-ink-pico-badge-part-2-wireless-sensor/). A second Pico, a Pico 2 W on a breadboard with a DHT22, that reads temperature and humidity.
> 3. **Part 3: Putting the Sensor on the Clock (this post).** The sensor's readings on the badge.
> 4. [Part 4: Reading the Sensor with a CLI](/2027-01-05-e-ink-pico-badge-part-4-sensor-cli/). Reading the sensor from any computer on the network with one CLI command.
> 5. [Part 5: A LAN-Only Blog for My Daughter](/2027-01-12-e-ink-pico-badge-part-5-kids-blog/). A LAN-only blog for my daughter on a pinless Pico W.

## Parts

Same hardware as Parts 1 and 2:

| Role | Board | Program |
| --- | --- | --- |
| Display | [Pico W](https://www.raspberrypi.com/products/raspberry-pi-pico/) + [Pico Inky Pack](https://shop.pimoroni.com/en-us/products/pico-inky-pack) | `clock.py` as `main.py` |
| Sensor | [Pico 2 W](https://www.raspberrypi.com/products/raspberry-pi-pico-2/) + [DHT22](https://www.amazon.com/HiLetgo-Temperature-Humidity-Electronic-Practice/dp/B0795F19W6) | `sensor.py` as `main.py` |

Both need to be on the same Wi-Fi network, which is my IoT Wi-Fi in my case. Both use Pimoroni MicroPython v1.29.0-2.

## What changed in the clock

The clock used to drop Wi-Fi after NTP. It now stays connected, opens a non-blocking UDP socket on port 5005, and keeps the queue drained in the main loop. The footer layout moved from a centered name and brand to two columns:

```python
# UDP port the sensor broadcasts to; must match PORT in sensor.py.
SENSOR_PORT = 5005
# No packet for this long -> footer shows "--°F" and "--%".
SENSOR_STALE_MS = 5 * 60 * 1000
# Sensor-only changes redraw at most this often (e-ink protection).
SENSOR_REDRAW_MIN_MS = 60 * 1000
TEMP_DECIMALS = 1
```

```python
def format_temp(t_f, decimals=1):
    if t_f is None:
        return "--" + DEGREE + "F"
    if decimals <= 0:
        text = "{:d}".format(int(round(t_f)))
    else:
        text = "{:.1f}".format(t_f)
    return text + DEGREE + "F"


def format_hum(h):
    if h is None:
        return "--%"
    return "{:d}%".format(int(round(h)))
```

```python
# Left column: name and brand. Right column: temperature and humidity.
_draw_text(NAME, left_x, NAME_Y, scale)
_draw_text(BRAND, left_x, BRAND_Y, scale)
_draw_text(temp_text, right_edge - temp_w, NAME_Y, scale)
_draw_text(hum_text, right_edge - hum_w, BRAND_Y, scale)
```

The display redraws when the minute changes, or when the sensor text changes, but never more than once a minute for a sensor-only change. That's to protect the e-ink panel.

## Step 1: Reload the display with the new clock

With the display Pico plugged into the Mac:

```bash
cd <PROJECT_FOLDER>   # the folder that holds clock.py
mpremote connect /dev/cu.usbmodem11301 cp clock.py :main.py + run clock.py
```

```text
footer: {'left_x': 6, 'right_edge': 290, 'scale': 2}
ntp: UTC (2026, 12, 7, 22, 50, 30)
wifi: up 192.168.1.222
udp: listening on port 5005
```

Leave that Terminal window open. You're waiting for a `sensor: ...` line.

## Step 2: Point the sensor at the display

The first plan was UDP broadcast (`255.255.255.255`), so the sensor wouldn't need the display's IP. On my IoT Wi-Fi, the broadcast never arrived. The display stayed on `udp: listening on port 5005` with no packets.

The fix is unicast. In `sensor.py`:

```python
# Where to send. If your router/AP filters broadcast or isolates Wi-Fi
# clients, set this to the display Pico's IP for direct unicast.
SEND_TO = "192.168.1.222"
PORT = 5005
```

Leave the display Pico running. Plug the sensor Pico into a **second** USB port on the Mac, find its port, and load the change:

```bash
mpremote connect list
# Display: /dev/cu.usbmodem11301
# Sensor:  /dev/cu.usbmodem11401

mpremote connect /dev/cu.usbmodem11401 cp sensor.py :main.py + reset
```

Within about 30 seconds the display Terminal should print something like:

```text
sensor: ('office', 73.0, 55.0, 12) from 192.168.1.234
```

And the bottom right of the screen should show `73.0°F` and `55%`.

## Step 3: Reserve the IPs

Unicast only works while the display keeps that IP. In the router, set a DHCP reservation for each Pico so the addresses don't move:

| Role | IP to reserve |
| --- | --- |
| Display Pico W | 192.168.1.222 |
| Sensor Pico 2 W | 192.168.1.234 |

If the display's IP ever changes, update `SEND_TO` in `sensor.py` and copy it to the sensor Pico again.

## Step 4: Put the sensor on a wall charger

Once it's working from the Mac:

1. Unplug the sensor Pico carefully so you don't knock the DHT22 or the wires loose.
2. Plug it into a USB charger (5 V / 1 A or more is plenty).
3. Watch the green LED. One short blink about every 30 seconds means it's sending.
4. The display should update within a minute or two.

Both Picos now start their programs on their own. You can leave them on wall power.

## Obstacles & fixes

### 1. UDP broadcast never arrived

- **What I saw:** the display log stopped at:

```text
udp: listening on port 5005
```

After a minute with the sensor powered and sending, there was still no `sensor:` line.

- **Cause:** my IoT Wi-Fi filters broadcast packets, or isolates Wi-Fi clients from each other. That's common on guest and IoT SSIDs. Broadcast (`255.255.255.255`) never reached the display.
- **Fix:** switch the sensor to unicast. Set `SEND_TO` to the display's IP (`192.168.1.222` in my case) and reload `sensor.py`. Reserve that IP in the router so it doesn't change.

### 2. Both Picos shared one port name

- **What I saw:** with only one Pico plugged in, both boards showed up as `/dev/cu.usbmodem11301` at different times. The Mac names the port after the USB socket, not the board.
- **Cause:** one cable, one socket, one name. Unplug the sensor and the display takes its place under the same name.
- **Fix:** plug both into the Mac at once, on two different USB ports. Then `mpremote connect list` shows both:

```text
/dev/cu.usbmodem11301 <DISPLAY_SERIAL> 2e8a:0005 MicroPython Board in FS mode
/dev/cu.usbmodem11401 <SENSOR_SERIAL> 2e8a:0005 MicroPython Board in FS mode
```

Use the serial numbers in the middle column to tell them apart. They show up here as `<DISPLAY_SERIAL>` and `<SENSOR_SERIAL>`. Leave the display running while you update the sensor on the other port.

### 3. `mpremote exec` stops `main.py`

- **What I saw:** after I checked the network details of each Pico over USB, the display stopped updating. The clock sat on the same time for five minutes, and I never unplugged it.
- **Cause:** commands like `mpremote … exec "…"` stop the running `main.py` so they can run their one-liner. The program stays stopped until the Pico is reset.
- **Fix:** after any `exec`, `run`, or REPL session, restart both boards:

```bash
mpremote connect /dev/cu.usbmodem11301 reset
mpremote connect /dev/cu.usbmodem11401 reset
```

The clock should refresh within a few seconds. The sensor sends again about every 30 seconds.

### 4. No Wi-Fi on the wall charger

- **What I saw:** after moving the sensor to a charger, the display stopped getting new data, and a ping to the sensor failed:

```text
❯ ping 192.168.1.234
PING 192.168.1.234 (192.168.1.234): 56 data bytes
Request timeout for icmp_seq 0
...
--- 192.168.1.234 ping statistics ---
15 packets transmitted, 0 packets received, 100.0% packet loss
```

The display at 192.168.1.222 still answered.

- **Cause:** the first version of `sensor.py` only retried Wi-Fi after a good DHT22 reading. If Wi-Fi failed at boot and the DHT22 was also stuck, the Pico never tried the network again.
- **Fix:** retry Wi-Fi every cycle, whether or not the sensor is reading:

```python
# Keep Wi-Fi up every cycle, even if the DHT22 is failing.
if not (wlan is not None and wlan.isconnected()):
    print("wifi: down, reconnecting")
    if wifi_connect():
        open_socket()
```

Reload that onto the sensor Pico. If it works on the Mac but fails on a charger, try a different charger or cable: the Wi-Fi chip needs short bursts of current that some cheap supplies can't provide.

### 5. The display looked frozen after a good move

- **What I saw:** I moved the sensor to a charger and could ping it, but the numbers on the display didn't change. A little later they did.
- **Cause:** the display only redraws when the rounded text changes, and at most once a minute. The sensor also averages its readings over two minutes. In a steady room, both sides look stuck even though packets are still arriving.
- **Fix:** none needed for the code. Two checks if you're not sure:
  1. Watch the green LED on the sensor. One short blink about every 30 seconds means it's sending.
  2. Breathe on the DHT22 for a few seconds. Humidity should jump, and the display should show it within a minute or two.

If the display gets no data for five minutes, it switches to `--°F` and `--%`. As long as it still shows numbers after that, readings are still arriving.

## Get the code

The code for both Picos (`clock.py` for the badge, `sensor.py` for the sensor) is in the [`inky-pack` folder](https://github.com/TGWAB/pi-pico/tree/main/inky-pack) of my pi-pico repo on GitHub, along with tests.

## Next: a CLI for the same data

The badge has the room temperature. Next I want the same numbers without walking over to it. [**Part 4**](/2027-01-05-e-ink-pico-badge-part-4-sensor-cli/) is a one-liner you can run from any computer on the network that prints the latest sensor reading to the Terminal.
