#!/bin/bash

N="\e[38;2;100;102;109m"
G="\e[0;32m"
R="\e[38;2;245;11;132m"
Y="\e[33m"
W="\e[0m"

bol="${W}\033[1m"
bord=$N
excr=$W
cent=$R
info=$R

A=" ${N}[${R}*${N}]$W"
AA=" ${N}[${R}!${N}]$W"

autor="${bol}$bord [$W ${info}Json Security${bord} ]"
script="${bol}$bord [$W ${info}TCP Server${bord} ]"

PORT=4444
DIRECTORY="./uploads"

banner() {
    echo -e """$R dddddd
                     ▄▄
     ${script}${R}  ██                █▄
   ▄▄                 ██                ██
   ██ ▄█▀ ██ ██ ████▄ ██ ▄███▄ ▄▀▀█▄ ▄████
   ████   ██ ██ ██ ██ ██ ██ ██ ▄█▀██ ██ ██
  ▄██ ▀█▄▄▀██▀█▄████▀▄██▄▀███▀▄▀█▄██▄█▀███
                ██
                ▀  $autor$W"""
}

usage() {
    echo -e """
 [!] Usage: $G $0$R -p$W <port>$R -d$W <output_dir>\n
    -p   listening port (default 4444)
    -d   directory to save files (default $DIRECTORY)
    """
    exit 1
}

check_tools() {
    command -v nc >/dev/null 2>&1 || { echo -e "\n$AA Error: netcat (nc) not found.$W" >&2; exit 1; }
    command -v tar >/dev/null 2>&1 || { echo -e "\n$AA Error: tar not found.$W" >&2; exit 1; }
}

while getopts "p:d:h" opt; do
    case $opt in
        p) PORT="$OPTARG" ;;
        d) DIRECTORY="$OPTARG" ;;
        h|*) usage ;;
    esac
done

check_tools

[[ ! -d "$DIRECTORY" ]] && mkdir -p "$DIRECTORY"

clear
banner

echo -e """
        ${N}[${R}-p${N}]$W PORT:$R $PORT$W
        ${N}[${R}-d${N}]$W OUTPUT DIR:$R $DIRECTORY$W
"""

echo -e "$A Listening in port $PORT for incoming connections...\n"

cd "$DIRECTORY" || exit 1

num=1
while true; do
	len=$(ls | wc -l)
    nc -l -p "$PORT" | tar xvf - &>/dev/null
	
	for i in $(ls | head -n "-${len}");do
		echo -e "  $N [${R}$num${N}]$W $i"
		let num=num+1
	done
	banner
    echo -e "\n$A Waiting files... \n"
done
