# kupload
This script is used to automatically and progressively upload files to a server configured by us.

<img src="https://github.com/JsonSecurity/Images/blob/main/scripts/http_kupload.png" />

### Technologies

<table>
  <tr>
    <th>Spring Boot</th>
    <th>NetCat</th>
    <th>Bash</th>
  </tr>
  <tr>
    <td>
        <img width="50px" src="https://camo.githubusercontent.com/28abd5ef347f4db16b2f3d39b2e8fd64269f747f987a65b1fa07fcad150a4f6d/68747470733a2f2f7777772e766563746f726c6f676f2e7a6f6e652f6c6f676f732f737072696e67696f2f737072696e67696f2d69636f6e2e737667" />
    </td>
    <td>
        <img width="50px" src="https://www.kali.org/tools/netcat/images/netcat-logo.svg" />
    </td>
    <td>
        <img width="50px" src="https://bashlogo.com/img/symbol/png/monochrome_light.png" />
    </td>
  </tr>
</table>

## Dependencies

```
pkg install maven -y
pkg install openjdk-17
```

## Download

```
git clone https://github.com/JsonSecurity/kupload
cd kupload
```

# Server HTTP (Spring Boot)

### Receiver

```
cd server_http
mvn spring-boot:run
```

### Sender

```
chmod +x http_kupload.sh
./http_kupload.sh <ip>
```

# Server TCP (NetCat)

### Receiver

```
cd server_tcp
mvn spring-boot:run
```

### Sender

```
chmod +x http_kupload.sh
./tcp_kupload.sh <ip>
```
