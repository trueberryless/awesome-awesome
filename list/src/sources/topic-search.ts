import { type Source, githubSearch } from "awesome-awesome";

/** Finds repositories with a topic. Below 700 stars, nothing can enter or stay in the list. */
export function topicSearch(topic: string): Source {
  return githubSearch({
    id: `topic:${topic}`,
    query: `topic:${topic} fork:false archived:false stars:>=700`,
  });
}
