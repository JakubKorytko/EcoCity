#!/bin/bash

source ./validate_port.sh
validate_port "$1" || exit 1

docker build -t eco-city . || exit 1

# A stopped container keeps its name, so remove it before starting a new one.
docker rm -f eco-city >/dev/null 2>&1

# A network of its own keeps the site apart from the other containers on the host.
docker network inspect eco-city >/dev/null 2>&1 || docker network create eco-city >/dev/null || exit 1

# The app sits behind nginx, which passes the visitor's address and protocol in headers.
docker run \
  --restart unless-stopped \
  --name eco-city \
  --network eco-city \
  --cap-drop ALL \
  --security-opt no-new-privileges \
  --memory="384m" \
  --cpus="1" \
  --pids-limit=100 \
  $([ -f .env ] && echo "--env-file .env") \
  -e DEMO_TRUST_PROXY=1 \
  -p "127.0.0.1:$1:2137" \
  -d \
  eco-city
