# Packs the judge's language runner definitions (the docker/ folder) into a small image.
# In Kubernetes it runs next to the judge daemon and builds the runner images inside it.
# Build context: ./docker
FROM docker:27-cli
COPY . /images
CMD ["sh", "/images/build-images.sh"]
