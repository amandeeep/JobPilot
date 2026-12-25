import axios from 'axios';
import boardToken from './boardToken.js';

const fetchGreenhouseJobs = async () => {
    const res = [];
    const batchSize = 5;

    for (let i = 0; i < boardToken.length; i += batchSize) {
        const batch = boardToken.slice(i, i + batchSize);

        const results = await Promise.all(
            batch.map(async (token) => {
                try {
                    const { data } = await axios.get(
                        `https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`,
                        { timeout: 15000 }
                    );

                    console.log(`${token}: ${data.jobs.length} jobs`);

                    return data.jobs.map(job => [
                        job.absolute_url,
                        job
                    ]);
                } catch (error) {
                    console.error(
                        `Greenhouse API error (${token}):`,
                        error.message
                    );

                    return [];
                }
            })
        );

        res.push(...results.flat());

        console.log(
            `Processed ${Math.min(i + batchSize, boardToken.length)}/${boardToken.length} boards`
        );
    }

    return res;
};

export default fetchGreenhouseJobs;