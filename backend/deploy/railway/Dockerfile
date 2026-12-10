# Image Railway : le binaire est compilé par la CI (le code généré n'est pas versionné), puis copié ici.
FROM alpine:3.20
RUN apk add --no-cache ca-certificates tzdata
COPY app /app
COPY entrypoint.sh /entrypoint.sh
RUN chmod 755 /app /entrypoint.sh
ENTRYPOINT ["/entrypoint.sh"]
