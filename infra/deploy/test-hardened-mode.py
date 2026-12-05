import copy
import unittest
import hardened_mode as h


class TopologyTest(unittest.TestCase):
    def fixture(self, p):
        v = {p + "_postgres17_dhi", p + "_silo"}
        images = {h.PG: "sha256:pg", h.SILO: "sha256:s3"}
        cs = []
        for service, suffix, dest, image in (("postgres","postgres17_dhi","/var/lib/postgresql",h.PG),
                                              ("minio","silo","/data",h.SILO)):
            cs.append({"Name":"/"+p+"-"+service, "Image":images[image],
                       "Config":{"Image":image,"Labels":{"com.docker.compose.project":p,"com.docker.compose.service":service}},
                       "State":{"Running":True,"Health":{"Status":"healthy"}},
                       "Mounts":[{"Type":"volume","Name":p+"_"+suffix,"Destination":dest,"RW":True}]})
        return v, cs, images

    def test_all_products(self):
        for p in h.PRODUCTS:
            with self.subTest(product=p):
                self.assertTrue(h.choose(p, *self.fixture(p)))
                self.assertFalse(h.choose(p, {p+"_postgres",p+"_objects"}, [], {}))

    def test_partial_or_staged(self):
        v, cs, images = self.fixture("cash")
        for volumes, containers in (({"cash_silo"}, cs), (v, []), (v, cs[:1]), (set(),cs)):
            with self.assertRaises(ValueError):
                h.choose("cash", volumes, containers, images)

    def test_wrong_mount_image_health_identity(self):
        v, cs, images = self.fixture("booking")
        mutations = (
            lambda c: c["Mounts"][0].update(Name="cash_postgres17_dhi"),
            lambda c: c["Mounts"][0].update(RW=False),
            lambda c: c.update(Image="sha256:unexpected"),
            lambda c: c["State"].update(Running=False),
            lambda c: c["State"]["Health"].update(Status="unhealthy"),
            lambda c: c["Config"]["Labels"].update({"com.docker.compose.project":"cash"}),
            lambda c: c["Mounts"].append({"Destination":"/var/lib/postgresql/data"}),
        )
        for change in mutations:
            altered = copy.deepcopy(cs)
            change(altered[0])
            with self.assertRaises(ValueError):
                h.choose("booking", v, altered, images)


if __name__ == "__main__":
    unittest.main()
